"""Default business rules. EVERY value here is an example (T02/T03) until the carpenter supplies real ones.
They are seeded once as version 1 and are edited by the admin afterwards (new versions)."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import RuleSet

DEFAULT_CONSTRAINTS = {
    "example": True,
    "width": [600, 4000],          # mm, per wall
    "height": [1800, 2800],
    "depth": [350, 700],
    "cell_width": [300, 1000],     # cells are auto-split so none exceeds the max
    "panel": 18,                   # board thickness
    "rail_min_depth": 550,
    "drawer_min_cell_width": 450,
    "drawer_height": 200,
    "hang_height": 1000,
    "shelf_gap": 250,
    "sliding_panel_max": 1000,     # widest sliding door panel
    "max_walls_walkin": 3,
    "max_count": 8,                # shelves / drawers per cell
    # Construction assumptions for the cut list (task 13). Common workshop practice, still examples.
    "cutlist": {
        "back": {"material": "plywood", "thickness": 5},          # screwed on the rear, covers the full W × H
        "drawer_box": {"material": "plywood", "thickness": 15},   # drawer box sides and back
        "drawer_bottom": {"material": "plywood", "thickness": 5},
        "slide_gap": 13,               # per side, ball-bearing slides
        "drawer_box_clearance": 50,    # box height = drawer_height - this
        "drawer_back_clearance": 20,   # space left behind the drawer box
        "door_gap": 3,                 # between doors and at the carcass edges
    },
}

DEFAULT_PRICING = {
    "example": True,
    "currency": "ILS",
    "body_per_m2": 1400,           # front area of the carcass
    "material_pct": {"oak": 125, "walnut": 140, "ash": 110, "white": 100},
    "door": {"hinged": 350, "sliding": 900, "none": 0},
    "mirror": 650,
    "handle": {"bar": 60, "knob": 45, "push": 90},
    "shelf": 110,
    "drawer": 380,
    "rail": 90,
}

DEFAULTS = {"constraints": DEFAULT_CONSTRAINTS, "pricing": DEFAULT_PRICING}


def active_rules(db: Session, kind: str) -> RuleSet:
    rule = db.scalars(select(RuleSet).where(RuleSet.kind == kind).order_by(RuleSet.version.desc())).first()
    if rule is None:
        raise RuntimeError(f"No {kind} rules configured")
    return rule


def get_rules(db: Session, kind: str, version: int) -> RuleSet | None:
    return db.scalars(select(RuleSet).where(RuleSet.kind == kind, RuleSet.version == version)).first()
