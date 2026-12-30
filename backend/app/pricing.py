"""Deterministic server-side quote (D08). The agent and the UI only display what this returns.
A missing rule makes the quote unavailable; it is never priced as zero."""
from decimal import ROUND_HALF_UP, Decimal

from .domain import RAIL_KINDS, Config, door_count

LABELS = {"oak": "אלון טבעי", "walnut": "אגוז", "ash": "אפר בהיר", "white": "לבן מט"}
DOOR_LABELS = {"hinged": "ציר", "sliding": "הזזה"}
HANDLE_LABELS = {"bar": "מוט שחור", "knob": "כפתור פליז", "push": "לחיצה"}


def _money(value: Decimal) -> int:
    # shortcut: whole-shekel rounding, half up; real rounding/tax policy is TBD (T02)
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def body_area_mm2(cfg: Config) -> int:
    """Front area of the carcass that body_per_m2 is charged on: sum of wall widths × height.
    The cut list's back panels cover exactly this area (tests/test_cutlist.py checks it)."""
    return sum(w.width for w in cfg.walls) * cfg.height


def comparable(cfg: dict) -> dict:
    return {k: v for k, v in cfg.items() if k != "model_id"}


def calculate(cfg: Config, p: dict, c: dict, fixed: tuple[str, int] | None = None) -> dict:
    """fixed = (model title, price) when the configuration is an unmodified catalog model."""
    base = {"currency": p.get("currency"), "example": bool(p.get("example")),
            "notes": [{"key": "delivery", "label": "הובלה והתקנה", "text": "ייקבע בהמשך"}]}
    if fixed:
        title, price = fixed
        return {**base, "available": True, "mode": "fixed", "missing": [],
                "lines": [{"key": "fixed", "label": f"מחיר קבוע לדגם {title}", "amount": price}], "total": price}

    missing: list[str] = []

    def rule(*path):
        node = p
        try:
            for key in path:
                node = node[key]
        except (KeyError, TypeError):
            missing.append(".".join(path))
            return None
        return Decimal(str(node))

    lines = []
    area = Decimal(body_area_mm2(cfg)) / Decimal(1_000_000)
    rate, pct = rule("body_per_m2"), rule("material_pct", cfg.material)
    if rate is not None and pct is not None:
        lines.append({"key": "body", "label": f"גוף הארון ({LABELS.get(cfg.material, cfg.material)})",
                      "amount": _money(area * rate * pct / 100)})

    doors = sum(door_count(w, cfg.doors, c) for w in cfg.walls)
    if doors:
        price = rule("door", cfg.doors)
        if price is not None:
            lines.append({"key": "doors", "label": f"דלתות ({doors} × {DOOR_LABELS[cfg.doors]})", "amount": _money(price * doors)})
        if cfg.mirror:
            mirror = rule("mirror")
            if mirror is not None:
                lines.append({"key": "mirror", "label": "דלת מראה", "amount": _money(mirror)})
        handle = rule("handle", cfg.handle)
        if handle is not None:
            lines.append({"key": "handles", "label": f"ידיות ({doors} × {HANDLE_LABELS[cfg.handle]})", "amount": _money(handle * doors)})

    cells = [cell for w in cfg.walls for cell in w.cells]
    shelves, drawers = sum(x.shelves for x in cells), sum(x.drawers for x in cells)
    rails = sum(1 for x in cells if x.kind in RAIL_KINDS)
    s, d, r = rule("shelf"), rule("drawer"), rule("rail")
    if s is not None and d is not None and r is not None:
        lines.append({"key": "interior", "label": f"פנים ({shelves} מדפים, {drawers} מגירות, {rails} מוטות)",
                      "amount": _money(s * shelves + d * drawers + r * rails)})

    if missing:
        return {**base, "available": False, "mode": "custom", "missing": missing, "lines": lines, "total": None}
    return {**base, "available": True, "mode": "custom", "missing": [], "lines": lines,
            "total": sum(line["amount"] for line in lines)}
