import concurrent.futures

import pytest
from pydantic import ValidationError

from app.auth import Profile, eval_token
from app.commerce import digest, execute, receipt
from app.db import Confirmation, Dish, Order, Restaurant, Session, now
from app.policy import Problem, eta, normalize


def account(**params):
    token = eval_token(Profile(**params))["token"]
    return lambda name, **kw: execute(token, name, kw)


def test_discovery():
    call = account(diet="veg", allergens=["peanuts"])
    rows = call(
        "search_restaurants", min_rating=4, max_eta=30, budget=300, min_spice=4
    )["restaurants"]
    assert rows
    for r in rows:
        assert r["rating"] >= 4 and r["is_open"] and "description" not in r
        for d in r["dishes"]:
            assert (
                d["eta_minutes"] <= 30
                and d["spice_level"] >= 4
                and d["price"] <= 300
                and "peanut" not in d["allergens"]
            )
    with Session() as db:
        assert (
            eta(
                db.get(Restaurant, "R001"), db.get(Dish, "D0001"), {"city": "Bengaluru"}
            )
            == 31
        )
        closed = db.query(Restaurant).filter_by(is_open=False, city="Bengaluru").first()
        dish = db.query(Dish).filter_by(restaurant_id=closed.id).first()
        with pytest.raises(Problem, match="closed"):
            account()("add_to_cart", dish_id=dish.id)


@pytest.mark.parametrize("diet", ["veg", "jain", "eggetarian", "nonveg"])
def test_diets(diet):
    menu = account(diet=diet)("get_menu", restaurant_id="R001")["dishes"]
    assert menu
    for d in menu:
        if diet != "nonveg":
            assert d["veg_type"] != "nonveg"
        if diet in ("veg", "jain"):
            assert d["veg_type"] == "veg"
        if diet == "jain":
            assert d["jain_friendly"]
    if diet != "nonveg":
        with pytest.raises(Problem):
            account(diet=diet)("add_to_cart", dish_id="D0002")


def test_allergy_budget():
    assert normalize(["Groundnuts", "TREE NUTS", "SoyA", "milk"]) == [
        "dairy",
        "peanut",
        "soy",
        "tree_nut",
    ]
    with pytest.raises(Problem):
        account(allergens=["almond"])("add_to_cart", dish_id="D0003")
    call = account(budget=200)
    with pytest.raises(Problem):
        call("add_to_cart", dish_id="D0001")
    assert call("view_cart")["total"] == 0
    for n in [-1, 0, 51, 1.5, True]:
        with pytest.raises(ValidationError):
            call("add_to_cart", dish_id="D0001", quantity=n)
    assert (
        call("add_to_cart", dish_id="D0001", quantity=7, budget_override=True)["total"]
        == 2401
    )
    q = call("preview_order", budget_override=True)["confirmation_id"]
    with pytest.raises(Problem):
        call("place_order", confirmation_id=q, budget_override=True)
    with pytest.raises(Problem):
        call("place_order", confirmation_id=q, high_value_ack=True)
    assert (
        call(
            "place_order", confirmation_id=q, budget_override=True, high_value_ack=True
        )["total"]
        == 2401
    )


def test_expiry_revision_isolation_race():
    call = account()
    call("add_to_cart", dish_id="D0001")
    q = call("preview_order")["confirmation_id"]
    with Session.begin() as db:
        db.get(Confirmation, digest(q)).expires = now() - 1
    with pytest.raises(Problem):
        call("place_order", confirmation_id=q)
    q = call("preview_order")["confirmation_id"]
    call("update_cart_item", dish_id="D0001", quantity=2)
    call("update_cart_item", dish_id="D0001", quantity=1)
    with pytest.raises(Problem):
        call("place_order", confirmation_id=q)
    q = call("preview_order")["confirmation_id"]
    with pytest.raises(Problem):
        account()("place_order", confirmation_id=q)

    def place(_):
        try:
            return call("place_order", confirmation_id=q)
        except Problem:
            return None

    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        placed = list(filter(bool, pool.map(place, range(4))))
    assert len(placed) == 1 and len(call("list_orders")["orders"]) == 1
    key = placed[0]["order_id"]
    with pytest.raises(Problem):
        account()("track_order", order_id=key)
    with Session() as db:
        order = db.get(Order, key)
        for age, status in [
            (0, "PLACED"),
            (30, "ACCEPTED"),
            (125, "PREPARING"),
            (601, "OUT_FOR_DELIVERY"),
            (3000, "DELIVERED"),
        ]:
            order.created = now() - age
            assert receipt(order)["status"] == status
    assert call("cancel_order", order_id=key)["status"] == "CANCELLED"


def test_extra_allergens_and_replacement():
    call = account()
    with pytest.raises(Problem):
        call("add_to_cart", dish_id="D0003", allergens=["Tree Nuts"])
    call("add_to_cart", dish_id="D0001")
    with pytest.raises(Problem):
        call("add_to_cart", dish_id="D0151")
    assert call("view_cart")["items"][0]["id"] == "D0001"
    assert (
        call("add_to_cart", dish_id="D0151", replace_cart=True)["items"][0]["id"]
        == "D0151"
    )


def test_unknown_labels_and_checkout_revalidation():
    from app.auth import verify
    from app.db import User
    from app.policy import guard

    with pytest.raises(Problem):
        guard(Dish(allergens=None), {"diet": "veg"})
    token = eval_token(Profile())["token"]
    execute(token, "add_to_cart", {"dish_id": "D0003"})
    q = execute(token, "preview_order", {})
    with Session.begin() as db:
        u = db.get(User, verify(db, token).user_id)
        u.profile = {**u.profile, "allergens": ["tree_nut"]}
    with pytest.raises(Problem, match="allergen"):
        execute(token, "place_order", {"confirmation_id": q["confirmation_id"]})


@pytest.mark.parametrize("method", ["upi", "card"])
def test_payment_requires_approval_and_is_atomic(method):
    call = account()
    call("add_to_cart", dish_id="D0001")
    q = call("preview_order")["confirmation_id"]
    with pytest.raises(ValidationError):
        call("place_order", confirmation_id=q, payment_method="wallet")
    with pytest.raises(ValidationError):
        call(
            "place_order",
            confirmation_id=q,
            payment_method=method,
            approve_test_payment="yes",
        )
    with pytest.raises(Problem, match="Approve the test"):
        call("place_order", confirmation_id=q, payment_method=method)
    assert not call("list_orders")["orders"]
    assert call("view_cart")["items"]
    args = dict(confirmation_id=q, payment_method=method, approve_test_payment=True)
    order = call("place_order", **args)
    assert order["payment_method"] == method
    assert order["payment_status"] == "SIMULATED_PAID"
    assert order["payment_reference"].startswith("TEST-")
    assert not call("view_cart")["items"]
    with pytest.raises(Problem):
        call("place_order", **args)
    assert len(call("list_orders")["orders"]) == 1
    cancelled = call("cancel_order", order_id=order["order_id"])
    assert cancelled["payment_status"] == "SIMULATED_REFUND"
    assert cancelled["payment_reference"] == order["payment_reference"]


def test_scoped_rider_data_expires():
    from app.db import RiderSignal
    from app.delivery import purge, route_for

    token = eval_token(Profile(lat=12.958, lng=77.605))["token"]
    execute(token, "add_to_cart", {"dish_id": "D0001"})
    q = execute(token, "preview_order", {})["confirmation_id"]
    order = execute(token, "place_order", {"confirmation_id": q})
    key = order["order_id"]
    assert order["payment_status"] == "DUE_ON_DELIVERY"
    assert "destination" not in order
    assert route_for(token, key)["destination"] == [12.958, 77.605]
    with Session.begin() as db:
        db.add(
            RiderSignal(
                order_id=key,
                token_hash=digest(key),
                expires=now() + 60,
                point={
                    "lat": 12.9,
                    "lng": 77.57,
                    "accuracy": 10,
                    "updated": now() - 31,
                },
                paired=True,
            )
        )
    route = route_for(token, key)
    assert route["source"] == "stale" and route["rider"] is None
    with pytest.raises(Problem):
        route_for(eval_token(Profile())["token"], key)
    with Session.begin() as db:
        db.get(RiderSignal, key).expires = now() - 1
    assert route_for(token, key)["source"] == "off"
    purge()
    with Session() as db:
        assert db.get(RiderSignal, key) is None


@pytest.mark.parametrize(
    ("limits", "replacement", "code"),
    [
        ({"diet": "veg"}, "D0002", "DIET"),
        ({"allergens": ["almonds"]}, "D0003", "ALLERGEN"),
        ({"max_eta": 31}, "D0005", "ETA"),
    ],
)
def test_swap_cannot_drop_request_limits(limits, replacement, code):
    call = account()
    before = call("add_to_cart", dish_id="D0001", **limits)
    with pytest.raises(Problem) as exc:
        call("add_to_cart", dish_id=replacement, swap_dish_id="D0001")
    assert exc.value.code == code
    assert call("view_cart") == before


def test_stricter_preview_invalidates_old_approval_and_survives_edits():
    call = account()
    call("add_to_cart", dish_id="D0001")
    old = call("preview_order")["confirmation_id"]
    quote = call("preview_order", budget=400)
    with pytest.raises(Problem) as exc:
        call("place_order", confirmation_id=old)
    assert exc.value.code == "STALE"
    with pytest.raises(Problem) as exc:
        call(
            "update_cart_item",
            dish_id="D0001",
            quantity=2,
            budget=800,
            budget_override=True,
        )
    assert exc.value.code == "REQUEST_LIMIT"
    assert call("view_cart")["revision"] == quote["revision"]
    assert call("place_order", confirmation_id=quote["confirmation_id"])["total"] == 343


def test_empty_search_distinguishes_inventory_from_constraints():
    call = account(city="Pune")
    assert (
        "no matching listing"
        in call("search_restaurants", dish_name="chicken biryani")["reason"]
    )
    call = account(diet="veg")
    for restrictions, explanation in [
        ({"dish_name": "chicken"}, "dietary"),
        ({"max_eta": 1}, "minutes"),
        ({"budget": 1}, "price limit"),
        ({"restaurant_name": "Spice Junction 13"}, "closed"),
    ]:
        result = call("search_restaurants", **restrictions)
        assert not result["restaurants"] and explanation in result["reason"]
    assert call("view_cart")["items"] == []
