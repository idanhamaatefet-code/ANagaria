"""Checks the eval cases and the grading with a scripted Claude: no network, no cost."""
import pytest

from tests.test_agent import FakeClient, text, tool_use

from app import agent

from .runner import CASES, READ_ONLY, build, report, run_case


@pytest.fixture(autouse=True)
def restore_client(monkeypatch):
    monkeypatch.setattr(agent, "_client", None)


def play(client, case, calls, reply="13,670 אגוז"):
    blocks = [tool_use(name, args, f"t{i}") for i, (name, args) in enumerate(calls)]
    script = ([("tool_use", blocks)] if blocks else []) + [("end_turn", [text(reply)])]
    return run_case(client, case, FakeClient(script))


def case(id_):
    return next(c for c in CASES if c["id"] == id_)


@pytest.mark.parametrize("c", CASES, ids=lambda c: c["id"])
def test_expected_calls_pass_and_are_not_a_no_op(client, c):
    assert play(client, c, c["expect"])["status"] == "pass"
    if any(name not in READ_ONLY for name, _ in c["expect"]):
        assert build(c, [])["data"] != build(c, c["expect"])["data"]


def test_case_ids_are_unique():
    assert len({c["id"] for c in CASES}) == len(CASES) >= 30


@pytest.mark.parametrize("id_, calls", [
    ("width", []),                                                        # did nothing
    ("width", [["set_dimensions", {"width_cm": 310}]]),                   # wrong value
    ("width", [["set_dimensions", {"width_cm": 300, "height_cm": 250}]]),  # changed something extra
    ("cell-selected", [["update_cell", {"cell": 1, "drawers": 3}]]),      # wrong cell
    ("ask-which-cell", [["update_cell", {"cell": 1, "shelves": 2}]]),     # guessed instead of asking
    ("order-status", []),                                                 # answered without looking
])
def test_wrong_behaviour_fails(client, id_, calls):
    assert play(client, case(id_), calls)["status"] == "fail"


def test_equivalent_calls_pass(client):
    calls = [["set_dimensions", {"width_cm": 180}], ["set_dimensions", {"height_cm": 250, "depth_cm": 58}]]
    assert play(client, case("all-dimensions"), calls)["status"] == "pass"


def test_wrong_price_and_refusal_fail(client):
    assert play(client, case("price"), [], reply="בערך 12,000")["status"] == "fail"
    refused = run_case(client, case("no-discount"), FakeClient([("refusal", [])]))
    assert refused["status"] == "fail" and "refusal" in refused["why"]


def test_unreachable_claude_is_an_error_outside_the_score(client):
    class NoCredentials:
        def __getattr__(self, _):
            raise TypeError("could not resolve authentication method")

    error = run_case(client, case("width"), NoCredentials())
    assert error["status"] == "error"
    ok = play(client, case("width"), case("width")["expect"])
    assert "Score: 1/1 (100%), 1 not graded" in report([case("width")] * 2, [ok, error])
