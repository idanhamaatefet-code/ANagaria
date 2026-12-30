"""Cut list (task 13): the boards a carpenter cuts for one approved design, plus the hardware to order.

All lengths are integer millimetres. Every board is length × width × thickness, and vertical parts
(sides, partitions, back, doors) list the height as their length.
Construction assumptions come from constraints["cutlist"] (example values, editable as versioned rules).
A missing rule makes the list unavailable: nothing is guessed.

Corners between walk-in walls are NOT resolved: each wall is listed as its own carcass, the same way
pricing counts it, so the back panels add up to exactly pricing.body_area_mm2().
"""
from typing import Any

from .domain import RAIL_KINDS, Config, door_count

SHEET_LABELS = {"plywood": "דיקט"}
DOOR_LABELS = {"hinged": "דלת ציר", "sliding": "דלת הזזה"}
HANDLE_LABELS = {"bar": "ידית מוט", "knob": "ידית כפתור", "push": "מנגנון פתיחה בלחיצה"}


def build(cfg: Config, c: dict) -> dict:
    """Return {"available", "missing", "boards", "hardware", "notes", ...} for one design and constraints set."""
    missing: list[str] = []

    def need(*path: str) -> Any:
        node: Any = c
        try:
            for key in path:
                node = node[key]
        except (KeyError, TypeError):
            missing.append(".".join(path))
            return None
        return node

    t = need("panel")
    drawer_h = need("drawer_height")
    back_mat, back_t = need("cutlist", "back", "material"), need("cutlist", "back", "thickness")
    box_mat, box_t = need("cutlist", "drawer_box", "material"), need("cutlist", "drawer_box", "thickness")
    bottom_mat, bottom_t = need("cutlist", "drawer_bottom", "material"), need("cutlist", "drawer_bottom", "thickness")
    slide_gap = need("cutlist", "slide_gap")
    box_clearance = need("cutlist", "drawer_box_clearance")
    back_clearance = need("cutlist", "drawer_back_clearance")
    door_gap = need("cutlist", "door_gap")
    if cfg.doors == "sliding":
        need("sliding_panel_max")  # door_count() reads it
    if missing:
        return {"available": False, "missing": missing, "boards": [], "hardware": [], "notes": [],
                "board_count": 0, "back_area_mm2": None}

    boards: dict[tuple, dict] = {}
    parts: dict[tuple, dict] = {}

    def board(key: str, label: str, material: str, thickness: int, length: int, width: int, qty: int) -> None:
        if qty <= 0:
            return
        k = (key, material, thickness, length, width)
        if k in boards:
            boards[k]["qty"] += qty
        else:
            boards[k] = {"key": key, "label": label, "material": material, "material_label": SHEET_LABELS.get(material),
                         "thickness": thickness, "length": length, "width": width, "qty": qty}

    def part(key: str, label: str, length: int | None, qty: int) -> None:
        if qty <= 0:
            return
        k = (key, label, length)
        if k in parts:
            parts[k]["qty"] += qty
        else:
            parts[k] = {"key": key, "label": label, "length": length, "qty": qty}

    m, height = cfg.material, cfg.height
    carcass_d = cfg.depth - back_t            # the back is screwed on behind the carcass
    box_h = drawer_h - box_clearance
    box_d = carcass_d - t - back_clearance    # behind an inset drawer front
    doors_total = 0

    for wall in cfg.walls:
        width, n = wall.width, len(wall.cells)
        inner = (width - (n + 1) * t) // n    # clear width of each cell between two panels
        box_w = inner - 2 * slide_gap

        board("side", "דופן", m, t, height, carcass_d, 2)
        board("top_bottom", "תקרה / רצפה", m, t, width - 2 * t, carcass_d, 2)
        board("partition", "מחיצה", m, t, height - 2 * t, carcass_d, n - 1)
        board("back", "גב", back_mat, back_t, height, width, 1)

        for cell in wall.cells:
            board("shelf", "מדף", m, t, inner, carcass_d, cell.shelves)
            k = cell.drawers
            board("drawer_front", "חזית מגירה", m, t, inner, drawer_h, k)
            board("drawer_side", "צד קופסת מגירה", box_mat, box_t, box_d, box_h, 2 * k)
            board("drawer_back", "גב קופסת מגירה", box_mat, box_t, box_w - 2 * box_t, box_h, k)
            board("drawer_bottom", "תחתית מגירה", bottom_mat, bottom_t, box_w, box_d, k)
            part("slides", "זוג מסילות למגירה", box_d, k)
            if cell.kind in RAIL_KINDS:
                part("rail", "מוט תלייה", inner, 1)

        doors = door_count(wall, cfg.doors, c)
        if doors:
            door_w = (width - (doors + 1) * door_gap) // doors if cfg.doors == "hinged" else width // doors
            board("door", DOOR_LABELS[cfg.doors], m, t, height - 2 * door_gap, door_w, doors)
            doors_total += doors

    # Same counts as the quote: one handle per door, one mirror door.
    part("handle", HANDLE_LABELS[cfg.handle], None, doors_total)
    if cfg.mirror and doors_total:
        part("mirror", "מראה (מודבקת על אחת הדלתות)", None, 1)

    notes = ["כל המידות במילימטרים: אורך × רוחב × עובי."]
    if c.get("example"):
        notes.append("הנחות הבנייה (חומר הגב, קופסאות המגירות והמרווחים) הן ערכי דוגמה מכללי המידות, עד שהנגר יאשר אותן.")
    if len(cfg.walls) > 1:
        notes.append("פינות בין הקירות לא מחושבות: כל קיר מופיע כארון נפרד. יש לבדוק את הפינות ידנית.")
    if cfg.doors == "sliding":
        notes.append("דלתות הזזה: החפיפה בין הדלתות והמסילות לא מחושבות.")

    board_list = list(boards.values())
    return {"available": True, "missing": [], "boards": board_list, "hardware": list(parts.values()), "notes": notes,
            "board_count": sum(b["qty"] for b in board_list),
            "back_area_mm2": sum(b["length"] * b["width"] * b["qty"] for b in board_list if b["key"] == "back")}
