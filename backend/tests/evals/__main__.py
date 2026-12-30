"""python -m tests.evals [case-id ...]   Calls the real Claude API: every run costs money."""
import sys

from .runner import CASES, PRICE_MODEL, report, run_case

import anthropic
from fastapi.testclient import TestClient

from app import settings
from app.main import app


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # Hebrew on a Windows console
    wanted = sys.argv[1:]
    cases = [c for c in CASES if not wanted or c["id"] in wanted]
    unknown = set(wanted) - {c["id"] for c in CASES}
    if unknown:
        print(f"Unknown case: {', '.join(sorted(unknown))}")
        return 2
    if not settings.AI_ENABLED:
        print("AI_ENABLED is false, so Noa is off.")
        return 2
    print(f"{len(cases)} requests to {settings.AI_MODEL}, effort {settings.AI_EFFORT}. This costs real money.")
    if input("Type yes to run: ").strip().lower() != "yes":
        return 2

    results = []
    with TestClient(app) as http:
        claude = anthropic.Anthropic()
        for case in cases:
            results.append(run_case(http, case, claude))
            print(f"{results[-1]['status']:5} {case['id']}", flush=True)
            if results[0]["status"] == "error":
                break  # no credentials, or no connection: the rest would fail the same way
    print(report(cases, results))
    if settings.AI_MODEL == PRICE_MODEL:
        print(f"Cost: about ${sum(r['cost'] for r in results):.2f}")
    return 1 if any(r["status"] == "error" for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
