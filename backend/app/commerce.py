"""One transaction per operation. Both transports use the same registry and policy."""

import hashlib
import json
import secrets
from collections import Counter, defaultdict

from sqlalchemy import delete, select

from . import contracts as c
from .auth import ACCESS, verify
from .db import Confirmation, Dish, Order, Restaurant, RiderSignal, Session, User, now
from .policy import Problem, Schema, check_budget, eta, guard

TOOLS = {}


def tool(inputs, outputs, write=False):
    def register(fn):
        TOOLS[fn.__name__] = (fn, inputs, outputs, write)
        return fn

    return register


def execute(token, name, args, *, mcp=False):
    fn, inputs, outputs, write = TOOLS[name]
    with Session.begin() as db:
        login = verify(db, token, mcp=mcp)
        if login.mcp_scope and name not in ACCESS[login.mcp_scope]:
            raise Problem(
                "SCOPE", "This assistant has no permission for that operation.", 403
            )
        params = inputs.model_validate(args)
        u = db.get(User, login.user_id, with_for_update=write)
        if write and login.mcp_scope:
            # A revocation waiting on the same owner lock must win before a later write.
            db.expire(login)
            verify(db, token, mcp=True)
        return outputs.model_validate(fn(db, u, params)).model_dump()


def eatery(r):
    return c.Eatery.model_validate(r, from_attributes=True).model_dump()


def food(d, r, p):
    return {
        **{k: getattr(d, k) for k in c.Food.model_fields if hasattr(d, k)},
        "eta_minutes": eta(r, d, p),
        "available": r.is_open,
    }


def matches(d, r, p, f):
    try:
        guard(d, p, f.model_dump())
        check_budget(d.price * f.quantity, p, [f.model_dump()], f.budget_override)
    except Problem:
        return False
    name = d.name.lower()
    return (
        f.min_spice <= d.spice_level <= f.max_spice
        and (not f.max_price or d.price <= f.max_price)
        and (not f.max_eta or eta(r, d, p) <= f.max_eta)
        and (not f.exclude_dish or f.exclude_dish.lower() not in name)
        and (
            f.query.lower() in name
            or f.query.lower() in r.name.lower()
            or f.query.lower() in r.cuisine.lower()
        )
    )


@tool(c.Search, c.Results)
def search_restaurants(db, u, f):
    """Find restaurants and up to four compatible dishes each. Query matches name, cuisine or dish. Budget covers all portions. ETA is in minutes."""
    stmt = (
        select(Restaurant, Dish)
        .join(Dish)
        .where(
            Restaurant.city == (f.city or u.profile["city"]),
            Restaurant.rating >= f.min_rating,
        )
    )
    groups = defaultdict(list)
    listed = False
    candidates = []
    for r, d in db.execute(stmt.order_by(Restaurant.id, Dish.id)):
        if (
            f.cuisine.lower() in r.cuisine.lower()
            and f.restaurant_name.lower() in r.name.lower()
            and f.dish_name.lower() in d.name.lower()
            and (
                not f.query
                or any(
                    f.query.casefold() in value.casefold()
                    for value in (d.name, r.name, r.cuisine)
                )
            )
        ):
            listed = True
            if f.open_only and not r.is_open:
                continue
            candidates.append((r, d))
            if matches(d, r, u.profile, f):
                groups[r].append(food(d, r, u.profile))
    key = {
        "rating": lambda d: -d["rating"],
        "eta": lambda d: d["eta_minutes"],
        "price": lambda d: d["price"],
        "spice": lambda d: -d["spice_level"],
    }[f.sort]
    results = []
    for r, dishes in groups.items():
        dishes.sort(key=key)
        results.append({**eatery(r), "dishes": dishes[:4]})
    results.sort(
        key=lambda r: -r["rating"] if f.sort == "rating" else key(r["dishes"][0])
    )
    return {
        "reason": "" if results else no_match_reason(candidates, listed, u.profile, f),
        "restaurants": results[f.offset : f.offset + f.limit],
        "count": len(results),
    }


def no_match_reason(candidates, listed, profile, f):
    """Only return aggregate bounds. Never suggest a dish outside the user's limits."""
    city = f.city or profile["city"]
    if not listed:
        return (
            f"No matching listing in {city} at this rating."
            if f.min_rating
            else f"There’s no matching listing in {city}."
        )
    if not candidates:
        return "The matching kitchens are all closed."
    viable = []
    for r, d in candidates:
        try:
            guard(d, profile, f.model_dump())
        except Problem:
            continue
        viable.append((r, d))
    if not viable:
        return "None of the matching dishes meet the dietary and allergen checks."
    affordable = []
    for r, d in viable:
        try:
            check_budget(
                d.price * f.quantity, profile, [f.model_dump()], f.budget_override
            )
        except Problem:
            continue
        if not f.max_price or d.price <= f.max_price:
            affordable.append((r, d))
    if not affordable:
        floor = min(d.price * f.quantity for _, d in viable)
        unit = "portion" if f.quantity == 1 else "portions"
        return f"The lowest diet-compatible total is ₹{floor} for {f.quantity} {unit}. It exceeds a price limit."
    if f.max_eta:
        fastest = min(eta(r, d, profile) for r, d in affordable)
        if fastest > f.max_eta:
            return f"The quickest diet-compatible option within budget takes {fastest} minutes, over your {f.max_eta}-minute limit."
    return "No dish fits all your remaining filters."


def get(db, model, key, lock=False):
    obj = db.get(model, key, with_for_update={"read": True} if lock else None)
    if not obj:
        raise Problem("MISSING", f"{model.__name__} not found.", 404)
    return obj


@tool(c.Menu, c.MenuResult)
def get_menu(db, u, f):
    """List compatible menu items with verified prices, allergens, spice, availability and ETA."""
    r = get(db, Restaurant, f.restaurant_id)
    dishes = db.scalars(
        select(Dish).where(Dish.restaurant_id == r.id).order_by(Dish.id)
    )
    return {
        "restaurant": eatery(r),
        "dishes": [
            food(d, r, u.profile) for d in dishes if matches(d, r, u.profile, f)
        ],
    }


def summary(db, u, *, validate=True, override=False):
    items = []
    restaurant = None
    limits = [line["limits"] for line in u.cart.values()]
    for key, line in sorted(u.cart.items()):
        d = get(db, Dish, key, validate)
        r = get(db, Restaurant, d.restaurant_id, validate)
        if validate:
            if not r.is_open:
                raise Problem(
                    "CLOSED", f"{r.name} is closed. Choose an open restaurant."
                )
            if r.city != u.profile["city"]:
                raise Problem(
                    "CITY", "Change your delivery city before adding this dish."
                )
            if restaurant and restaurant["id"] != r.id:
                raise Problem(
                    "REPLACE",
                    "Your cart has another restaurant. Confirm replacement or keep your current items.",
                )
            guard(d, u.profile, *limits)
        restaurant = eatery(r)
        q = line["quantity"]
        items.append({**food(d, r, u.profile), "quantity": q, "subtotal": q * d.price})
    total = sum(i["subtotal"] for i in items)
    minutes = max((i["eta_minutes"] for i in items), default=0)
    if validate:
        check_budget(total, u.profile, limits, override)
        if any(lim.get("max_eta") and minutes > lim["max_eta"] for lim in limits):
            raise Problem(
                "ETA", f"This cart takes {minutes} minutes, longer than requested."
            )
    return dict(
        restaurant=restaurant,
        items=items,
        total=total,
        eta_minutes=minutes,
        high_value=total > 2000,
        over_budget=bool(u.profile.get("budget") and total > u.profile["budget"]),
        revision=u.revision,
    )


def mutate(db, u, cart, override=False, validate=True):
    u.cart = cart
    u.revision += 1
    return summary(db, u, validate=validate, override=override)


def cart_limits(cart, request):
    """A swap must retain restrictions even when the last original line disappears."""
    limits = request.model_dump(include={"budget", "allergens", "diet", "max_eta"})
    for line in cart.values():
        prior = line["limits"]
        limits["allergens"] = sorted(set(limits["allergens"] + prior["allergens"]))
        limits["diet"] = min(
            [limits["diet"], prior["diet"]],
            key=["jain", "veg", "eggetarian", "nonveg"].index,
        )
        for key in ("budget", "max_eta"):
            if prior.get(key):
                limits[key] = min(prior[key], limits[key] or prior[key])
    return limits


def restrict_cart(cart, request):
    limits = cart_limits(cart, request)
    return {key: {**line, "limits": limits} for key, line in cart.items()}


@tool(c.Add, c.Cart, True)
def add_to_cart(db, u, p):
    """Add portions, optionally swapping an existing dish atomically. Only use replace_cart or budget_override with explicit permission. Supply request-specific restrictions."""
    cart = {} if p.replace_cart else dict(u.cart)
    if p.restaurant_id and get(db, Dish, p.dish_id).restaurant_id != p.restaurant_id:
        raise Problem("RESTAURANT", "Dish belongs to another restaurant.")
    if p.swap_dish_id and not cart.pop(p.swap_dish_id, None):
        raise Problem("MISSING", "Dish to swap is no longer in your cart.")
    old = cart.get(p.dish_id, {})
    q = old.get("quantity", 0) + p.quantity
    if q > 50:
        raise Problem("QUANTITY", "Maximum 50 portions per dish.")
    limits = cart_limits(u.cart if not p.replace_cart else {}, p)
    cart[p.dish_id] = {"quantity": q, "limits": limits}
    return mutate(db, u, restrict_cart(cart, p), p.budget_override)


@tool(c.Change, c.Cart, True)
def update_cart_item(db, u, p):
    """Set the exact number of portions of an existing dish, from 1 to 50."""
    if p.dish_id not in u.cart:
        raise Problem("MISSING", "Dish is not in your cart.")
    cart = restrict_cart(u.cart, p)
    cart[p.dish_id]["quantity"] = p.quantity
    return mutate(db, u, cart, p.budget_override)


@tool(c.Item, c.Cart, True)
def remove_from_cart(db, u, p):
    """Remove all portions of one selected dish."""
    if p.dish_id not in u.cart:
        raise Problem("MISSING", "Dish is not in your cart.")
    return mutate(
        db, u, {k: v for k, v in u.cart.items() if k != p.dish_id}, validate=False
    )


@tool(Schema, c.Cart, True)
def clear_cart(db, u, p):
    """Remove every item from the user's cart on request."""
    return mutate(db, u, {})


@tool(Schema, c.Cart)
def view_cart(db, u, p):
    """Read current items, quantities, subtotal, final total in rupees and delivery estimate."""
    return summary(db, u, validate=False)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


@tool(c.Preview, c.Quote, True)
def preview_order(db, u, p):
    """Validate the whole order. Return a five-minute confirmation_id bound to this cart. Obtain approval before placing."""
    if not u.cart:
        raise Problem("EMPTY", "Choose a dish before checking out.")
    # Persist tighter checkout limits. An earlier approval cannot outlive this change.
    cart = restrict_cart(u.cart, p)
    if cart != u.cart:
        data = mutate(db, u, cart, p.budget_override)
    else:
        data = summary(db, u, override=p.budget_override)
    secret = secrets.token_urlsafe(32)
    expiry = now() + 300
    db.add(
        Confirmation(
            id=digest(secret), user_id=u.id, digest=digest(data), expires=expiry
        )
    )
    return {**data, "confirmation_id": secret, "expires_at": expiry}


def receipt(o):
    elapsed = now() - o.created
    minutes = o.summary["eta_minutes"]
    prep = max(i["prep_minutes"] for i in o.summary["items"])
    status = (
        "CANCELLED"
        if o.cancelled
        else "DELIVERED"
        if elapsed >= minutes * 60
        else "OUT_FOR_DELIVERY"
        if elapsed >= prep * 60
        else "PREPARING"
        if elapsed >= 120
        else "ACCEPTED"
        if elapsed >= 30
        else "PLACED"
    )
    method = o.summary.get("payment_method", "cod")
    if status == "CANCELLED":
        payment_status = "VOID" if method == "cod" else "SIMULATED_REFUND"
    else:
        payment_status = (
            "DUE_ON_DELIVERY"
            if method == "cod" and status != "DELIVERED"
            else "SIMULATED_PAID"
        )
    return {
        **o.summary,
        "payment_method": method,
        "payment_status": payment_status,
        "payment_reference": o.summary.get("payment_reference"),
        "order_id": o.id,
        "created": o.created,
        "arrival": o.created + minutes * 60,
        "status": status,
        "cancellable": status in ("PLACED", "ACCEPTED"),
    }


@tool(c.Place, c.Receipt, True)
def place_order(db, u, p):
    """Approve a fresh preview once. Require high_value_ack over ₹2,000, budget_override over the default, and explicit test payment approval for UPI/card."""
    quote = db.scalar(
        select(Confirmation)
        .where(
            Confirmation.id == digest(p.confirmation_id), Confirmation.user_id == u.id
        )
        .with_for_update()
    )
    if not quote or quote.used or quote.expires <= now():
        raise Problem(
            "CONFIRMATION",
            "Confirmation expired, invalid or already used. Review the cart again.",
            409,
        )
    data = summary(db, u, override=p.budget_override)
    if not data["items"] or not secrets.compare_digest(quote.digest, digest(data)):
        raise Problem("STALE", "Cart or pricing changed. Request a new preview.", 409)
    if data["high_value"] and not p.high_value_ack:
        raise Problem(
            "HIGH_VALUE", "Please explicitly acknowledge this order above ₹2,000."
        )
    if p.payment_method != "cod" and not p.approve_test_payment:
        raise Problem(
            "PAYMENT_REQUIRED", "Approve the test payment or choose cash on delivery."
        )
    # A simulated payment is recorded only if the checkout transaction commits.
    data["payment_method"] = p.payment_method
    data["payment_reference"] = (
        None if p.payment_method == "cod" else "TEST-" + secrets.token_hex(6).upper()
    )
    quote.used = True
    order = Order(
        user_id=u.id,
        summary=data,
        address=u.profile["address"] or u.profile["city"],
        destination=[u.profile["lat"], u.profile["lng"]]
        if u.profile.get("lat") is not None
        else None,
    )
    db.add(order)
    mutate(db, u, {})
    db.flush()
    return receipt(order)


def owned(db, u, key, lock=False):
    stmt = select(Order).where(Order.user_id == u.id, Order.id == key)
    order = db.scalar(stmt.with_for_update() if lock else stmt)
    if not order:
        raise Problem("MISSING", "Order not found.", 404)
    return order


@tool(c.Track, c.Receipt)
def track_order(db, u, p):
    """Get current order status, arrival timestamp and cancellation eligibility."""
    return receipt(owned(db, u, p.order_id))


@tool(c.Track, c.Receipt, True)
def cancel_order(db, u, p):
    """Cancel a specific order before preparation begins, only at the customer's request."""
    order = owned(db, u, p.order_id, True)
    if not receipt(order)["cancellable"]:
        raise Problem("TOO_LATE", "Only placed or accepted orders can be cancelled.")
    order.cancelled = True
    db.execute(delete(RiderSignal).where(RiderSignal.order_id == order.id))
    return receipt(order)


@tool(Schema, c.History)
def list_orders(db, u, p):
    """Return the latest 50 orders for this account."""
    return {
        "orders": [
            receipt(o)
            for o in db.scalars(
                select(Order)
                .where(Order.user_id == u.id)
                .order_by(Order.created.desc())
                .limit(50)
            )
        ]
    }


@tool(Schema, c.Preferences)
def get_preferences(db, u, p):
    """Summarize recent purchases since the last memory reset."""
    orders = [
        o.summary
        for o in db.scalars(
            select(Order)
            .where(
                Order.user_id == u.id,
                Order.created > u.memory_since,
                Order.cancelled.is_(False),
            )
            .order_by(Order.created.desc())
            .limit(100)
        )
    ]

    def top(names):
        return [k for k, v in Counter(names).most_common(3)]

    items = [i for o in orders for i in o["items"]]
    return dict(
        dishes=top(i["name"] for i in items),
        restaurants=top(o["restaurant"]["name"] for o in orders),
        cuisines=top(o["restaurant"]["cuisine"] for o in orders),
        average_total=round(sum(o["total"] for o in orders) / max(1, len(orders))),
        average_spice=round(
            sum(i["spice_level"] for i in items) / max(1, len(items)), 1
        ),
    )


@tool(c.MealRequest, c.Plans)
def plan_meal(db, u, p):
    """Compare cheapest, fastest and highest average rated meals for 1–6 people. One distinct dish each, same open kitchen, total budget. Dessert-only kitchens require a named dish, cuisine or restaurant. Read only. Pass back request and chosen plan_id to add_meal."""
    from .planner import optimize

    if p.city and p.city != u.profile["city"]:
        raise Problem("CITY", "Change your delivery city before planning this meal.")
    menus = defaultdict(list)
    rows = (
        select(Restaurant, Dish)
        .join(Dish)
        .where(Restaurant.city == u.profile["city"], Restaurant.is_open.is_(True))
        .order_by(Restaurant.id, Dish.id)
    )
    for r, d in db.execute(rows):
        if r.cuisine == "Desserts" and not (p.cuisine or p.query or p.restaurant_name):
            continue
        if (
            p.restaurant_name.casefold() in r.name.casefold()
            and p.cuisine.casefold() in r.cuisine.casefold()
        ):
            menus[r].append((d, food(d, r, u.profile)))
    result = optimize(
        ((eatery(r), dishes) for r, dishes in menus.items()), u.profile, p
    )
    for option in result["options"]:
        # This is a snapshot identifier, never an authority to check out.
        option["plan_id"] = digest([u.id, u.revision, result["request"], option])
    return result


@tool(c.SelectMeal, c.Cart, True)
def add_meal(db, u, p):
    """Apply a selected plan_meal option atomically. Pass back the unchanged request. Only replace an existing cart with explicit permission. Preview and confirmation remain mandatory."""
    plans = plan_meal(db, u, p.request)
    chosen = next(
        (
            o
            for o in plans["options"]
            if secrets.compare_digest(o["plan_id"], p.plan_id)
        ),
        None,
    )
    if not chosen:
        raise Problem(
            "STALE", "The cart, preferences or menu changed. Compare meals again.", 409
        )
    if u.cart and not p.replace_cart:
        raise Problem(
            "REPLACE",
            "This plan replaces your whole cart. Confirm replacement or keep your current items.",
        )
    limits = cart_limits({}, p.request)
    cart = {item["id"]: dict(quantity=1, limits=limits) for item in chosen["dishes"]}
    result = mutate(db, u, cart)
    # summary has locked the selected rows. Check for menu changes during optimization.
    by_id = {d["id"]: d for d in chosen["dishes"]}
    if result["restaurant"] != chosen["restaurant"] or any(
        any(line[k] != v for k, v in by_id[line["id"]].items())
        for line in result["items"]
    ):
        raise Problem("STALE", "This menu changed. Compare meals again.", 409)
    return result
