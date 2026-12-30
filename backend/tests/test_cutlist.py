from decimal import ROUND_HALF_UP, Decimal

import pytest

from app import cutlist, domain, pricing, seed
from app.rules import DEFAULT_CONSTRAINTS as C, DEFAULT_PRICING as P

from .test_flow import API, new_design

MATERIALS = {"oak", "walnut", "ash", "white"}


def _op(cfg, op, **args):
    return domain.apply_op(cfg, op, args, C, MATERIALS)


def _designs():
    out = {m.title: domain.parse(m.template) for m in seed.catalog()}
    wardrobe = domain.new_config("wardrobe", C, "oak")
    out["odd width 2401"] = _op(wardrobe, "set_dimensions", width=2401)
    out["sliding + mirror"] = _op(_op(wardrobe, "set_appearance", doors="sliding", mirror=True), "apply_template", name="drawers")
    walkin = _op(domain.new_config("walkin", C, "oak"), "set_category", category="walkin", walls=3)
    out["walkin, 3 different walls"] = _op(_op(walkin, "set_dimensions", width=3100, wall=1), "set_dimensions", width=1700, wall=2)
    return out


DESIGNS = _designs()


def _qty(result, key):
    return sum(item["qty"] for item in result["boards"] + result["hardware"] if item["key"] == key)


@pytest.mark.parametrize("name", DESIGNS)
def test_back_panels_cover_exactly_the_priced_area(name):
    cfg = DESIGNS[name]
    result = cutlist.build(cfg, C)
    back = sum(b["length"] * b["width"] * b["qty"] for b in result["boards"] if b["key"] == "back")
    assert back == pricing.body_area_mm2(cfg) == result["back_area_mm2"]
    # ...and that area is what the quote's body line is charged on.
    body = next(line for line in pricing.calculate(cfg, P, C)["lines"] if line["key"] == "body")
    expected = Decimal(back) / Decimal(1_000_000) * P["body_per_m2"] * P["material_pct"][cfg.material] / 100
    assert body["amount"] == int(expected.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@pytest.mark.parametrize("name", DESIGNS)
def test_counts_match_what_the_quote_counts(name):
    cfg = DESIGNS[name]
    result = cutlist.build(cfg, C)
    cells = [cell for w in cfg.walls for cell in w.cells]
    doors = sum(domain.door_count(w, cfg.doors, C) for w in cfg.walls)
    assert _qty(result, "shelf") == sum(x.shelves for x in cells)
    assert _qty(result, "drawer_front") == _qty(result, "slides") == sum(x.drawers for x in cells)
    assert _qty(result, "drawer_side") == 2 * sum(x.drawers for x in cells)
    assert _qty(result, "rail") == sum(1 for x in cells if x.kind in domain.RAIL_KINDS)
    assert _qty(result, "door") == _qty(result, "handle") == doors
    assert _qty(result, "mirror") == (1 if cfg.mirror and doors else 0)
    assert _qty(result, "side") == 2 * len(cfg.walls)
    assert _qty(result, "partition") == sum(len(w.cells) - 1 for w in cfg.walls)


@pytest.mark.parametrize("name", DESIGNS)
def test_every_board_is_real_and_fits_the_wardrobe(name):
    cfg = DESIGNS[name]
    result = cutlist.build(cfg, C)
    largest = max(cfg.height, *(w.width for w in cfg.walls))
    assert result["available"] and result["boards"]
    for b in result["boards"]:
        assert b["qty"] > 0 and b["thickness"] > 0, b
        assert 0 < b["length"] <= largest and 0 < b["width"] <= largest, b


def test_identical_boards_are_grouped():
    cfg = DESIGNS["חדר ארונות L"]  # two identical walls
    sides = [b for b in cutlist.build(cfg, C)["boards"] if b["key"] == "side"]
    assert len(sides) == 1 and sides[0]["qty"] == 4


def test_walkin_says_corners_are_not_calculated():
    notes = cutlist.build(DESIGNS["חדר ארונות U"], C)["notes"]
    assert any("פינות" in n for n in notes)
    assert not any("פינות" in n for n in cutlist.build(DESIGNS["odd width 2401"], C)["notes"])


def test_missing_rule_makes_the_list_unavailable():
    rules = {k: v for k, v in C.items() if k != "cutlist"}
    result = cutlist.build(DESIGNS["odd width 2401"], rules)
    assert result["available"] is False and result["boards"] == []
    assert "cutlist.back.material" in result["missing"]


def test_cutlist_endpoint_needs_admin_and_an_approved_design(client, customer, admin_headers):
    conf = new_design(client, customer)
    order = client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer).json()
    url = f"{API}/admin/orders/{order['id']}/cutlist"
    assert client.get(url, headers=customer).status_code == 403
    pending = client.get(url, headers=admin_headers)
    assert pending.status_code == 409 and pending.json()["code"] == "not_approved"

    client.post(f"{API}/admin/orders/{order['id']}/review", json={}, headers=admin_headers)
    r = client.get(url, headers=admin_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    data = order["current"]["data"]
    assert body["available"] and body["version"] == order["current"]["version"]
    assert body["back_area_mm2"] == sum(w["width"] for w in data["walls"]) * data["height"]


def test_constraints_rules_validate_the_cutlist_section(client, admin_headers):
    rules = client.get(f"{API}/admin/rules/constraints", headers=admin_headers).json()
    assert "cutlist" in rules["data"] and rules["missing_defaults"] == {}
    bad = {**rules["data"], "cutlist": {**rules["data"]["cutlist"], "door_gap": -1}}
    assert client.put(f"{API}/admin/rules/constraints", json=bad, headers=admin_headers).status_code == 422
    tall = {**rules["data"], "cutlist": {**rules["data"]["cutlist"], "drawer_box_clearance": rules["data"]["drawer_height"]}}
    assert client.put(f"{API}/admin/rules/constraints", json=tall, headers=admin_headers).status_code == 422
    try:
        old = {k: v for k, v in rules["data"].items() if k != "cutlist"}  # a rule set from before task 13
        assert client.put(f"{API}/admin/rules/constraints", json=old, headers=admin_headers).status_code == 200
        again = client.get(f"{API}/admin/rules/constraints", headers=admin_headers).json()
        assert "cutlist" not in again["data"] and "cutlist" in again["missing_defaults"]
    finally:
        client.put(f"{API}/admin/rules/constraints", json=rules["data"], headers=admin_headers)
