import math
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

City = Literal["Bengaluru", "Delhi", "Mumbai", "Hyderabad", "Chennai", "Pune"]
Diet = Literal["veg", "jain", "eggetarian", "nonveg"]
Money = Annotated[int, Field(strict=True, gt=0, le=100000)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=50)]
Coords = {
    "Bengaluru": (12.9716, 77.5946),
    "Delhi": (28.6139, 77.209),
    "Mumbai": (19.076, 72.8777),
    "Pune": (18.5204, 73.8567),
    "Chennai": (13.0827, 80.2707),
    "Hyderabad": (17.385, 78.4867),
}
ALIASES = {
    "peanut": "peanuts|peanut|groundnuts|groundnut|moongphali",
    "tree_nut": "tree nut|tree nuts|almonds?|cashews?|walnuts?|pistachios?|hazelnuts?",
    "egg": "eggs?|anda",
    "soy": "soya?|soybeans?|soy beans?",
    "dairy": "dairy|milk|lactose|milk products|dahi|paneer|cheese|butter|ghee|curd|yogurt",
    "gluten": "gluten|wheat|atta|maida",
    "shellfish": "shellfish|shrimps?|prawns?|crabs?|lobsters?|crustaceans?",
}


class Problem(Exception):
    def __init__(self, code, message, status=400):
        self.code, self.message, self.status = code, message, status

    def data(self):
        return {"code": self.code, "message": self.message}


def normalize(values):
    result = set()
    for v in values:
        value = re.sub("[-_ ]+", " ", v.lower().strip())
        if value in ("nut", "nuts"):
            result.update(["tree_nut", "peanut"])
            continue
        key = next((k for k, p in ALIASES.items() if re.fullmatch(p, value)), None)
        if not key:
            raise ValueError(
                "Allergen not covered by this menu. Unable to verify safety."
            )
        result.add(key)
    return sorted(result)


class Schema(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


class Restrictions(Schema):
    diet: Diet = "nonveg"
    allergens: list[str] = Field(default_factory=list, max_length=25)
    budget: Money | None = None

    @field_validator("allergens")
    @classmethod
    def aliases(cls, values):
        return normalize(values)


class Profile(Restrictions):
    city: City = "Bengaluru"
    name: str = Field(default="", max_length=70)
    address: str = Field(default="", max_length=250)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def coordinate_pair(self):
        if (self.lat is None) != (self.lng is None):
            raise ValueError("Supply both latitude and longitude.")
        return self


def distance_km(lat, lng, end_lat, end_lng):
    a, b = math.radians(lat), math.radians(end_lat)
    h = (
        math.sin((a - b) / 2) ** 2
        + math.cos(a) * math.cos(b) * math.sin(math.radians(lng - end_lng) / 2) ** 2
    )
    return 12742 * math.asin(math.sqrt(min(1, h)))


def eta(r, d, p):
    travel = 30
    if None not in (r.lat, r.lng):
        lat, lng = (
            Coords[r.city]
            if p.get("lat") is None or p["city"] != r.city
            else (p["lat"], p["lng"])
        )
        km = distance_km(lat, lng, r.lat, r.lng)
        travel = max(2, math.ceil(km * 60 / 24))
    return d.prep_minutes + travel


def guard(d, *profiles):
    if not isinstance(d.allergens, list) or any(a not in ALIASES for a in d.allergens):
        raise Problem(
            "UNKNOWN", "Allergen details are incomplete. Please choose another dish."
        )
    for p in profiles:
        diet = p.get("diet", "nonveg")
        allowed = {
            "nonveg": {"veg", "egg", "nonveg"},
            "veg": {"veg"},
            "eggetarian": {"veg", "egg"},
            "jain": {"veg"},
        }
        if d.veg_type not in allowed[diet] or (diet == "jain" and not d.jain_friendly):
            raise Problem("DIET", f"{d.name} does not fit a {diet} diet.")
        if set(p.get("allergens", [])).intersection(d.allergens):
            raise Problem("ALLERGEN", f"{d.name} contains an excluded allergen.")


def check_budget(total, profile, limits, override):
    cap = profile.get("budget")
    if any(p.get("budget") and total > p["budget"] for p in limits):
        raise Problem(
            "REQUEST_LIMIT",
            f"₹{total} exceeds your requested limit. Choose a cheaper meal or explicitly change your request.",
        )
    if cap and total > cap and not override:
        raise Problem(
            "BUDGET",
            f"₹{total} exceeds your ₹{cap} default budget. Approve a one-time budget override to continue.",
        )
