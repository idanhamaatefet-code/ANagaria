"""Password hashing, signed bearer tokens, auth dependencies and a small rate limiter."""
import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from . import settings
from .db import User, get_db


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
    except ValueError:
        return False
    candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    return hmac.compare_digest(candidate.hex(), digest)


def _sign(payload: str) -> str:
    mac = hmac.new(settings.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).decode().rstrip("=")


def make_token(user_id: int) -> str:
    payload = f"{user_id}.{int(time.time()) + settings.TOKEN_TTL_SECONDS}"
    return f"{payload}.{_sign(payload)}"


def read_token(token: str) -> int | None:
    try:
        uid, exp, sig = token.split(".")
    except ValueError:
        return None
    if not hmac.compare_digest(sig, _sign(f"{uid}.{exp}")) or int(exp) < time.time():
        return None
    return int(uid)


def make_share_token(config_id: str, version: int, expires: int) -> str:
    """A separate, purpose-bound credential for one read-only design version."""
    payload = f"share1.{config_id}.{version}.{expires}"
    return f"{payload}.{_sign('design-share:' + payload)}"


def read_share_token(token: str) -> tuple[str, int, int] | None:
    if len(token) > 256 or not token.isascii():
        return None
    parts = token.split(".")
    if len(parts) != 5:
        return None
    purpose, config_id, version, expires, sig = parts
    if purpose != "share1" or not config_id or not version.isascii() or not version.isdigit() or not expires.isascii() or not expires.isdigit():
        return None
    payload = ".".join(parts[:4])
    if not hmac.compare_digest(sig, _sign("design-share:" + payload)) or int(expires) <= time.time():
        return None
    return config_id, int(version), int(expires)


def error(status: int, code: str, message: str, **extra) -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message": message, **extra})


def optional_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    uid = read_token(authorization[7:])
    return db.get(User, uid) if uid else None


def require_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise error(401, "auth_required", "נדרשת התחברות")
    return user


def require_admin(user: User = Depends(require_user)) -> User:
    if user.role != "admin":
        raise error(403, "forbidden", "אין הרשאה")
    return user


class RateLimiter:
    # shortcut: in-process memory, per instance; move to a shared store if the backend scales out
    def __init__(self, per_minute: int):
        self.per_minute = per_minute
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        q = self.hits[key]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= self.per_minute:
            raise error(429, "rate_limited", "יותר מדי בקשות. נסו שוב בעוד דקה.")
        q.append(now)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    return forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
