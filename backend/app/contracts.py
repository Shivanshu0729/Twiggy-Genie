from typing import Annotated, Literal

from pydantic import Field, StrictBool

from .policy import City, Money, Quantity, Restrictions, Schema

DishID = Annotated[str, Field(pattern=r"^D\d{4}$")]
RestID = Annotated[str, Field(pattern=r"^R\d{3}$")]
Spice = Annotated[int, Field(ge=0, le=5)]
Text = Annotated[str, Field(max_length=90)]


class Filters(Restrictions):
    query: Text = ""
    min_spice: Spice = 0
    max_spice: Spice = 5
    max_price: Money | None = None
    max_eta: int | None = Field(None, gt=0, le=500)
    quantity: Quantity = 1
    budget_override: StrictBool = False
    exclude_dish: Text = ""


class Search(Filters):
    dish_name: Text = ""
    city: City | None = None
    cuisine: Text = ""
    restaurant_name: Text = ""
    min_rating: float = Field(0, ge=0, le=5)
    open_only: StrictBool = True
    sort: Literal["rating", "eta", "price", "spice"] = "rating"
    limit: int = Field(20, ge=1, le=30)
    offset: int = Field(0, ge=0)


class Menu(Filters):
    restaurant_id: RestID


class Item(Schema):
    dish_id: DishID


class Change(Item, Restrictions):
    quantity: Quantity
    budget_override: StrictBool = False
    max_eta: int | None = Field(None, gt=0, le=500)


class Add(Item, Restrictions):
    quantity: Quantity = 1
    budget_override: StrictBool = False
    replace_cart: StrictBool = False
    swap_dish_id: DishID | None = None
    restaurant_id: RestID | None = None
    max_eta: int | None = Field(None, gt=0, le=500)


class Preview(Restrictions):
    budget_override: StrictBool = False
    max_eta: int | None = Field(None, gt=0, le=500)


PaymentMethod = Literal["cod", "upi", "card"]


class Place(Schema):
    payment_method: PaymentMethod = Field(
        "cod",
        description="Cash on delivery or a simulated UPI/card payment. No funds move.",
    )
    approve_test_payment: StrictBool = Field(
        False,
        description="Set only when the customer explicitly approves a simulated digital payment.",
    )
    confirmation_id: str = Field(min_length=20, max_length=120)
    high_value_ack: StrictBool = False
    budget_override: StrictBool = False


class Track(Schema):
    order_id: str = Field(pattern="^[a-f0-9]{32}$")


class Eatery(Schema):
    id: RestID
    city: City
    name: str
    cuisine: str
    rating: float
    is_open: bool
    open_hours: str
    price_band: int


class Food(Schema):
    id: DishID
    restaurant_id: RestID
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    rating: float
    eta_minutes: int
    available: bool


class Match(Eatery):
    dishes: list[Food]


class Results(Schema):
    reason: str = ""
    restaurants: list[Match]
    count: int


class MenuResult(Schema):
    restaurant: Eatery
    dishes: list[Food]


class Line(Food):
    quantity: int
    subtotal: int


class Cart(Schema):
    restaurant: Eatery | None
    items: list[Line]
    total: int
    eta_minutes: int
    high_value: bool
    over_budget: bool
    revision: int


class Quote(Cart):
    confirmation_id: str
    expires_at: int


class Receipt(Cart):
    payment_method: PaymentMethod
    payment_status: Literal[
        "DUE_ON_DELIVERY", "SIMULATED_PAID", "SIMULATED_REFUND", "VOID"
    ]
    payment_reference: str | None
    order_id: str
    created: int
    status: Literal[
        "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"
    ]
    arrival: int
    cancellable: bool


class History(Schema):
    orders: list[Receipt]


class Preferences(Schema):
    dishes: list[str]
    restaurants: list[str]
    cuisines: list[str]
    average_total: int
    average_spice: float


class MealRequest(Restrictions):
    people: int = Field(
        ge=1,
        le=6,
        strict=True,
        description="One different dish per person, from one open restaurant.",
    )
    query: Text = Field("", description="At least one dish must contain this name.")
    cuisine: Text = ""
    restaurant_name: Text = ""
    city: City | None = None
    min_spice: Spice = 0
    max_spice: Spice = 5
    max_eta: int | None = Field(None, gt=0, le=500)


PlanKey = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class Meal(Schema):
    plan_id: PlanKey
    wins: list[Literal["price", "eta", "rating"]]
    restaurant: Eatery
    dishes: list[Food]
    total: int
    eta_minutes: int
    average_rating: float
    shares: list[int]


class Plans(Schema):
    request: MealRequest
    options: list[Meal]
    restaurants_checked: int
    kitchens_matched: int
    budget_limit: int | None
    reason: str


class SelectMeal(Schema):
    request: MealRequest
    plan_id: PlanKey
    replace_cart: StrictBool = False
