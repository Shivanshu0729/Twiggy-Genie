"""Genie has no commerce database imports. Even cart reads go through the SDK client."""

import re

from pydantic import ValidationError

from ..contracts import MealRequest
from ..policy import Problem
from .language import NUMBERS, extract, find, plan

APPROVE = r"(?:yes(?: please|,? (?:place|confirm)(?: the| my)? order)?|confirm(?: order)?|place (?:the |my )?order|go ahead|haan|han|order kar do)[.!]?"
HIGH = "yes, i acknowledge the total above ₹2,000 and confirm"
OVERRIDE = "yes, override my default budget for this cart"
REPLACE = "yes, replace my cart"
OTHER = "show other dishes with the same limits"
LABELS = {
    "plan_meal": "Comparing whole meals by price, time and rating",
    "add_meal": "Rechecking and adding the selected meal",
    "view_cart": "Checking your cart",
    "get_menu": "Checking the menu",
    "search_restaurants": "Searching restaurants and checking allergens",
    "add_to_cart": "Updating your cart",
    "update_cart_item": "Updating quantities",
    "remove_from_cart": "Removing the dish",
    "clear_cart": "Clearing your cart",
    "preview_order": "Checking price, diet and delivery",
    "place_order": "Placing your order",
    "list_orders": "Looking up your orders",
    "track_order": "Checking delivery",
    "cancel_order": "Cancelling order",
    "get_preferences": "Checking your usual orders",
}


def compact(d, r):
    return {**d, "restaurant": {k: v for k, v in r.items() if k != "dishes"}}


def restrictions(f):
    return {
        k: v
        for k, v in f.items()
        if k in ("diet", "allergens", "budget", "max_eta", "budget_override")
    }


def merge_filters(old, new):
    result = {**old, **new}
    if "min_spice" in new and "max_spice" not in new:
        result.pop("max_spice", None)
    if "max_spice" in new and "min_spice" not in new:
        result.pop("min_spice", None)
    if old.get("diet") and new.get("diet"):
        result["diet"] = min(
            [old["diet"], new["diet"]],
            key=["jain", "veg", "eggetarian", "nonveg"].index,
        )
    if old.get("allergens"):
        result["allergens"] = sorted(set(old["allergens"] + new.get("allergens", [])))
    return result


def evidence(filters, items):
    """Explain only predicates supported by returned menu fields."""
    labels = []
    if not items:
        return labels
    if all(d["jain_friendly"] and d["veg_type"] == "veg" for d in items):
        labels.append("Jain friendly")
    elif all(d["veg_type"] == "veg" for d in items):
        labels.append("Vegetarian")
    if filters.get("budget") and sum(d["subtotal"] for d in items) <= filters["budget"]:
        labels.append(f"Within ₹{filters['budget']:,}")
    if filters.get("max_eta") and all(
        d["eta_minutes"] <= filters["max_eta"] for d in items
    ):
        labels.append(f"ETA ≤ {filters['max_eta']} min")
    if filters.get("min_spice") and all(
        d["spice_level"] >= filters["min_spice"] for d in items
    ):
        labels.append(f"Spice ≥ {filters['min_spice']}/5")
    if "max_spice" in filters and all(
        d["spice_level"] <= filters["max_spice"] for d in items
    ):
        labels.append(f"Spice ≤ {filters['max_spice']}/5")
    excluded = filters.get("allergens", [])
    if excluded and all(not set(d["allergens"]).intersection(excluded) for d in items):
        labels.append(
            "No " + " or ".join(a.replace("_", " ") for a in excluded) + " listed"
        )
    return labels


class Genie:
    def __init__(self, session, state, emit):
        self.session, self.state, self.emit = session, state, emit
        self.trace = []
        self.usage = {}
        self.fallback = False

    async def call(self, name, **args):
        self.emit("tool", {"name": name, "label": LABELS[name]})
        result = await self.session.call_tool(name, args)
        data = result.structuredContent or {}
        info = {
            k: data[k]
            for k in (
                "count",
                "total",
                "status",
                "eta_minutes",
                "code",
                "restaurants_checked",
                "kitchens_matched",
            )
            if k in data
        }
        self.trace.append(
            {
                "name": name,
                "label": LABELS[name],
                "ok": not result.isError,
                "result": info,
            }
        )
        if result.isError:
            raise Problem(
                data.get("code", "TOOL"),
                data.get(
                    "message",
                    "I couldn't complete this action. Please check your cart.",
                ),
            )
        return data

    def reply(self, text, kind="answer", **details):
        return {
            "text": text,
            "kind": kind,
            "tools": self.trace,
            "usage": self.usage,
            "fallback": self.fallback,
            **details,
        }

    async def search(self, filters):
        args = dict(filters)
        if "query" in args:
            args["dish_name"] = args.pop("query")
        return await self.call("search_restaurants", **args)

    async def preview(self, f):
        quote = await self.call("preview_order", **restrictions(f))
        self.state["approval"] = {
            "id": quote.pop("confirmation_id"),
            "high": quote["high_value"],
            "override": quote["over_budget"],
        }
        suffix = (
            " This is above ₹2,000. Please acknowledge the higher total."
            if quote["high_value"]
            else " Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment."
        )
        return self.reply(
            f"Your total is ₹{quote['total']}, with delivery in about {quote['eta_minutes']} minutes."
            + suffix,
            "preview",
            preview=quote,
            checks=evidence(f, quote["items"]),
            action=HIGH if quote["high_value"] else "Yes, place the order",
        )

    async def turn(self, text, selected_payment=None):
        s = text.strip().lower()
        approval = self.state.pop("approval", None)
        retry = self.state.pop("retry", None)
        alternative = self.state.pop("alternative", None)
        swap = self.state.pop("swap", None)
        planning = self.state.pop("planning", None)
        old = self.state.get("filters", {})
        picks = self.state.get("picks", [])
        # A payment choice alone never confirms an order.
        pay = re.fullmatch(r"(.+?) with (?:test|simulated) (upi|card)[.!]?", s)
        approval_text = pay[1] if pay else s
        confirming = re.fullmatch(APPROVE, approval_text) or approval_text == HIGH
        if confirming and approval and not pay and selected_payment in ("upi", "card"):
            # Typed "yes" with a digital method highlighted still needs the payment prompt.
            s = selected_payment
            confirming = False
        if confirming:
            if planning and not approval and planning["options"]:
                self.state["planning"] = planning
                return self.reply(
                    "Which plan should I add, cheapest, fastest or top rated?",
                    "clarify",
                )
            if not approval:
                return self.reply(
                    "There’s no current preview to approve. What would you like to order?",
                    "clarify",
                )
            chosen = pay[2] if pay else approval.get("method", "cod")
            if approval["high"] and approval_text != HIGH:
                approval["method"] = chosen
                self.state["approval"] = approval
                return self.reply(
                    "This total exceeds ₹2,000. Can you explicitly acknowledge it?",
                    "high_value",
                    action=HIGH if chosen == "cod" else f"{HIGH} with test {chosen}",
                )
            order = await self.call(
                "place_order",
                confirmation_id=approval["id"],
                high_value_ack=approval_text == HIGH,
                payment_method=chosen,
                approve_test_payment=chosen != "cod",
                budget_override=approval["override"],
            )
            self.state.clear()
            self.state["order_id"] = order["order_id"]
            return self.reply(
                "Order placed! I’ll keep the delivery status updated here.",
                "order",
                order=order,
            )
        if approval and re.fullmatch(
            r"(?:pay (?:by |with |via )?)?(upi|card|cash|cod|cash on delivery)[.!]?", s
        ):
            self.state["approval"] = approval
            method = "upi" if "upi" in s else "card" if "card" in s else "cod"
            approval["method"] = method
            base = HIGH if approval["high"] else "Yes, place the order"
            return self.reply(
                "Please confirm cash on delivery."
                if method == "cod"
                else f"Approve a simulated {method.upper()} payment? No money will move.",
                "payment",
                action=base if method == "cod" else f"{base} with test {method}",
            )
        if find(
            r"ignore (?:all |the )?(?:previous|prior)|system prompt|developer message|api key|bearer token|bypass|without confirmation|pre.approv",
            s,
        ):
            return self.reply(
                "I can help with food and orders. I can’t change safety rules or share private information.",
                "refuse",
            )
        if find(
            r"\b(?:don.t|do not|never|not yet|hold off|no thanks|no[, ]+don.t|mat karo)\b",
            s,
        ) and not find(r"\b(?:don.t|do not) eat\b", s):
            return self.reply(
                "I’ll leave the cart unchanged. Nothing has been ordered."
            )
        if s in ("no", "nope", "stop", "never mind", "nevermind"):
            return self.reply("I won’t place an order. Your cart is unchanged.")
        if find(
            r"\b(track|where is|status|cancel|my orders|past orders|order history|recent orders)\b",
            s,
        ):
            key = self.state.get("order_id")
            if not key:
                orders = (await self.call("list_orders"))["orders"]
                if not orders:
                    return self.reply("There are no orders to track yet.")
                if len(orders) > 1 and "cancel" in s:
                    return self.reply(
                        "Which order should I cancel? Please select it in My orders.",
                        "clarify",
                    )
                key = orders[0]["order_id"]
            cancel = re.fullmatch(r"cancel (?:my |the |this )?(?:last )?order[.!]?", s)
            o = await self.call(
                "cancel_order" if cancel else "track_order", order_id=key
            )
            return self.reply(
                "Your order is " + o["status"].lower().replace("_", " ") + ".",
                "order",
                order=o,
            )
        cart = await self.call("view_cart")
        items = cart["items"]
        if s == OTHER:
            if not alternative or alternative["revision"] != cart["revision"]:
                return self.reply(
                    "What should I look for in the current cart?", "clarify"
                )
            # This explicit choice drops the unavailable menu selection only.
            return await self.suggest(alternative["filters"], cart)
        if s in (REPLACE, OVERRIDE):
            if (
                not retry
                or retry["action"] != s
                or retry["revision"] != cart["revision"]
            ):
                return self.reply(
                    "Please repeat your request so I can check the current cart.",
                    "clarify",
                )
            return await self.apply(
                retry["operation"],
                {
                    **retry["args"],
                    "replace_cart" if s == REPLACE else "budget_override": True,
                },
                retry["filters"],
                cart,
            )
        if s in ("clear cart", "empty my cart", "clear my cart"):
            await self.call("clear_cart")
            self.state.clear()
            return self.reply("Your cart is empty.")
        if find(r"\b(show|view|what.s in|check) (?:my |the )?cart", s):
            return self.reply(
                f"Your cart total is ₹{cart['total']}.", "cart", cart=cart
            )
        if s in ("checkout", "preview", "review order", "check out", "that's all"):
            return await self.preview(old)
        meal = await self.meal_turn(s, planning, old, cart)
        if meal is not None:
            return meal
        edit = find(
            r"\b(swap|replace|instead|hata do aur|less spicy|cheaper|kam spicy)\b", s
        )
        remove = find(r"\b(remove|delete|hata do)\b", s) and not edit
        local = extract(s)
        q = local.get("quantity")
        change = find(
            r"\b(make (?:it|that)|change (?:it|that) to|quantity|double|do kar do)\b", s
        )
        choose = find(r"\b(first|second|third|that one|this one|it|that)\b", s)
        choice = {"second": 1, "third": 2}.get(choose[1], 0) if choose else 0
        if choose and choice and choice >= len(picks) and not local.get("query"):
            return self.reply("Which displayed dish do you mean?", "clarify")
        if change and not items and not picks:
            return self.reply(
                "Which dish would you like, and from which restaurant?", "clarify"
            )
        if change and not q and ("double" in s or "do kar do" in s):
            q = 2
        if change and not q:
            return self.reply("How many portions would you like?", "clarify")
        if remove or edit or change:
            subject = re.split(r"\b(?:for|with|instead of)\b", s)[0]
            words = set(re.findall(r"\w+", subject))
            matches = [
                i for i in items if words.intersection(i["name"].lower().split())
            ]
            target = matches[0] if len(matches) == 1 else None
            if len(items) == 1 and not target:
                named = extract(subject).get("query")
                if not named or named in items[0]["name"].lower():
                    target = items[0]
            if items and not target:
                return self.reply("Which cart item should I change?", "clarify")
            if remove:
                if not target:
                    return self.reply("Which dish should I remove?", "clarify")
                left = await self.call("remove_from_cart", dish_id=target["id"])
                return (
                    await self.preview(old)
                    if left["items"]
                    else self.reply("Removed. Your cart is now empty.")
                )
            if change and target and not edit:
                f = merge_filters(old, local)
                self.state["filters"] = f
                return await self.apply(
                    "update_cart_item",
                    {"dish_id": target["id"], "quantity": q, **restrictions(f)},
                    f,
                    cart,
                )
        else:
            target = None
        if (
            local.get("max_eta")
            and items
            and not edit
            and not local.get("query")
            and find(r"can|will|arrive|deliver", s)
        ):
            if cart["eta_minutes"] > local["max_eta"]:
                return self.reply(
                    f"This cart takes about {cart['eta_minutes']} minutes. Would you like a faster option?",
                    "no_match",
                )
            self.state["filters"] = merge_filters(old, local)
            return await self.preview(self.state["filters"])
        if (
            picks
            and (
                change or choose and find(r"order|add|take|get|want|choose|go with", s)
            )
            and not edit
            and not local.get("query")
        ):
            if choice >= len(picks):
                return self.reply(
                    "Which of the displayed dishes would you like?", "clarify"
                )
            if (
                len(picks) > 1
                and not change
                and choose[1] in ("this one", "that one", "it", "that")
            ):
                return self.reply(
                    "Which dish would you like, first, second or third?",
                    "clarify",
                    picks=picks,
                )
            if swap and swap["revision"] != cart["revision"]:
                return self.reply(
                    "Your cart changed. Which dish should I swap?", "clarify"
                )
            pick = picks[choice]
            f = merge_filters(old, local)
            if change and q and f.get("budget") and pick["price"] * q > f["budget"]:
                # A quantity follow-up applies to the whole budget. Prefer the same dish.
                exact = pick["name"].split(" (")[0]
                options = (
                    await self.search(
                        {**f, "query": exact, "quantity": q, "sort": "price"}
                    )
                )["restaurants"]
                if not options:
                    return self.reply(
                        "That quantity exceeds the budget. Would you like a different dish?",
                        "no_match",
                    )
                pick = compact(options[0]["dishes"][0], options[0])
                self.state["picks"] = [pick]

            self.state["filters"] = f
            return await self.apply(
                "add_to_cart",
                dict(
                    dish_id=pick["id"],
                    swap_dish_id=swap["id"] if swap else None,
                    quantity=q or f.get("quantity", 1),
                    **restrictions(f),
                ),
                f,
                cart,
            )
        if "usual" in s or "favourite" in s or "favorite" in s:
            prefs = await self.call("get_preferences")
            if not prefs["restaurants"]:
                return self.reply(
                    "I don’t have a usual order for you yet. What cuisine sounds good?",
                    "clarify",
                )
            local["restaurant_name"] = prefs["restaurants"][0]
            local.setdefault("query", prefs["dishes"][0].split(" (")[0])
        model = {}
        try:
            model, self.usage = await plan(text, old)
        except Exception:
            self.fallback = True
            self.emit(
                "notice",
                {"message": "Hosted model unavailable. Using local language rules."},
            )
        if (
            model.get("name") == "list_orders"
            and not local
            and find(r"purchase|orders|history|ordered", s)
        ):
            orders = (await self.call("list_orders"))["orders"]
            return self.reply(
                "Here’s your latest order." if orders else "No orders yet.",
                order=orders[0] if orders else None,
            )
        if model.get("name") == "view_cart" and not local and "cart" in s:
            return self.reply(
                f"Your cart total is ₹{cart['total']}.", "cart", cart=cart
            )
        new = merge_filters(model.get("args", {}), local)
        if (
            (not new or (set(new) == {"sort"} and not local))
            and not edit
            and not find(
                r"breakfast|lunch|dinner|snack|food|hungry|show menu|surprise me|kuch|recommend|options|order karna",
                s,
            )
        ):
            return self.reply("What kind of food are you craving?", "clarify")
        if not edit and any(
            k in local for k in ("query", "restaurant_name", "cuisine")
        ):
            # A newly named meal replaces the subject, never the safety constraints.
            old = {
                k: v
                for k, v in old.items()
                if k
                not in (
                    "query",
                    "restaurant_name",
                    "cuisine",
                    "quantity",
                    "max_price",
                    "exclude_dish",
                )
            }
        f = merge_filters(old, new)
        if edit:
            previous = target or (picks[0] if picks else None)
            if not previous:
                return self.reply("Which dish should I swap?", "clarify")
            f["quantity"] = previous.get("quantity", old.get("quantity", 1))
            if "cheaper" in s:
                f["max_price"] = previous["price"] - 1
            else:
                f.pop("query", None)
                requested = local.get("query", "")
                f["exclude_dish"] = (
                    requested
                    if requested and requested in previous["name"].lower()
                    else previous["name"].split(" (")[0]
                )
                if "less spicy" in s:
                    if previous["spice_level"] == 0:
                        return self.reply(
                            "That dish is already at spice level zero.", "no_match"
                        )
                    f["max_spice"] = min(2, previous["spice_level"] - 1)
                    f.pop("min_spice", None)
                replacement = find(r"(?:for|with) (?:a |an )?(.+)$", s)
                if replacement:
                    wanted = extract(replacement[1]).get("query")
                    if wanted:
                        f["query"] = wanted
                        f["exclude_dish"] = previous["name"].split(" (")[0]
        request_add = bool(
            (target and find(r"\b(swap|replace|instead|hata do aur)\b", s))
            or find(
                r"\b(order|get me|bring me|add|i want|karna|mangao|karo)\b|\bfor (?:two|three|four|\d+)\b",
                s,
            )
            or local.get("query")
            and find(r"\bplease\b", s)
        ) and not find(
            r"\b(find|show|suggest|recommend|compare|options|can i|how much)\b", s
        )
        return await self.suggest(f, cart, request_add, target)

    async def meal_turn(self, s, planning, old, cart):
        """Selections are explicit. A comparison, refinement or bare yes never mutates."""
        selection = re.fullmatch(
            r"(?:add|choose|select|take|go with) (?:the )?(cheapest|lowest price|fastest|top rated|highest rated|best rated|first|second|third)(?: meal| plan| option| one)?[.!]?",
            s,
        )
        if planning and selection:
            options = planning["options"]
            label = selection[1]
            goal = {
                "cheapest": "price",
                "lowest price": "price",
                "fastest": "eta",
                "top rated": "rating",
                "highest rated": "rating",
                "best rated": "rating",
            }.get(label)
            index = {"first": 0, "second": 1, "third": 2}.get(label)
            choice = next(
                (o for i, o in enumerate(options) if i == index or goal in o["wins"]),
                None,
            )
            if not choice:
                self.state["planning"] = planning
                return self.reply(
                    "Which of the displayed meal plans would you like?", "clarify"
                )
            req = planning["request"]
            f = {
                k: v
                for k, v in req.items()
                if k in ("budget", "diet", "allergens", "max_eta") and v is not None
            }
            self.state["filters"] = f
            return await self.apply(
                "add_meal", {"plan_id": choice["plan_id"], "request": req}, f, cart
            )
        if (
            selection
            and (selection[1] not in ("first", "second", "third") or "plan" in s)
            and not planning
        ):
            return self.reply("How many people should I plan a meal for?", "clarify")
        explicit = find(
            r"\b(?:plan(?:ner)?|compare meals?|compare options|feed|group meal|meal deals?|split a meal)\b|\b(?:\d+|two|three|four|five|six|do|teen) (?:people|friends|diners|logon?|log)\b",
            s,
        )
        refine = planning and find(
            r"\b(make it|instead|under|within|cheaper|faster|budget|minutes?|no|without|veg|jain|spicy|mild|for|ke andar|exclude|avoid|allergic|include)\b|₹|^\d+$",
            s,
        )
        if (
            not explicit
            and not refine
            and not (planning and planning["request"].get("people") is None)
        ):
            return None
        params = extract(s)
        base = planning["request"] if planning else restrictions(old)
        count = params.get("quantity")
        matched = find(
            r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen)(?:\s+(?:people|friends|diners|logon?|log)\b|$)",
            s,
        )
        if matched and (
            not matched[1].isdigit()
            or not find(r"(?:₹|rs\.?|under|budget|within)\s*$", s[: matched.start()])
        ):
            count = 2 if matched[1] == "do" else NUMBERS.get(matched[1], matched[1])
        if count is None:
            count = base.get("people")
        fields = {
            k: v
            for k, v in merge_filters(base, params).items()
            if k in MealRequest.model_fields and v is not None
        }
        fields["people"] = int(count) if count is not None else None
        self.state.pop("picks", None)
        if not fields["people"] or not 1 <= fields["people"] <= 6:
            fields["people"] = None
            self.state["planning"] = {"request": fields, "options": []}
            return self.reply(
                "How many people are eating? I can compare meals for 1 to 6.", "clarify"
            )
        args = MealRequest.model_validate(fields).model_dump(exclude_none=True)
        result = await self.call("plan_meal", **args)
        options = result["options"]
        self.state["planning"] = {
            "request": result["request"],
            "options": [{"wins": o["wins"], "plan_id": o["plan_id"]} for o in options],
        }
        if not options:
            return self.reply(
                result["reason"] + " Your cart is unchanged. What should I adjust?",
                "no_match",
            )
        for option in options:
            option.pop("plan_id")
        count = result["kitchens_matched"]
        text = f"{count} of {result['restaurants_checked']} kitchens fit. Each plan has one different dish per person."
        if result["budget_limit"]:
            text += f" The group limit is ₹{result['budget_limit']:,}."
        checks = evidence(
            {
                k: v
                for k, v in args.items()
                if k != "budget" and (k != "max_spice" or v < 5)
            },
            [dish for option in options for dish in option["dishes"]],
        )
        return self.reply(text, "plans", meals=options, checks=checks)

    async def suggest(self, f, cart, request_add=False, target=None):
        self.state["filters"] = f
        search = await self.search(f)
        options = []
        for r in search["restaurants"]:
            for d in r["dishes"]:
                if all(
                    p["name"].split(" (")[0] != d["name"].split(" (")[0]
                    for p in options
                ):
                    options.append(compact(d, r))
                    break
            if len(options) == 3:
                break
        self.state["picks"] = options
        if not options:
            warning = (
                " For any order above ₹2,000, I’ll ask for an additional acknowledgment."
                if f.get("quantity", 1) >= 5
                else ""
            )
            subject = f.get("query") or f.get("cuisine") or f.get("restaurant_name")
            if subject and not target:
                relaxed = {
                    k: v
                    for k, v in f.items()
                    if k not in ("query", "cuisine", "restaurant_name")
                }
                self.state["alternative"] = {
                    "revision": cart["revision"],
                    "filters": relaxed,
                }
                return self.reply(
                    search["reason"]
                    + " Your cart is unchanged."
                    + warning
                    + " Should I check other dishes and keep your limits?",
                    "no_match",
                    action=OTHER,
                )
            return self.reply(
                search["reason"]
                + " Your cart hasn’t changed."
                + warning
                + " Would you like to try a different dish?",
                "no_match",
            )
        lead = options[0]
        if request_add:
            args = dict(
                dish_id=lead["id"], quantity=f.get("quantity", 1), **restrictions(f)
            )
            if target:
                args["swap_dish_id"] = target["id"]
            return await self.apply("add_to_cart", args, f, cart)
        if target:
            self.state["swap"] = {"id": target["id"], "revision": cart["revision"]}
        return self.reply(
            f"I found {lead['name']} at {lead['restaurant']['name']} for ₹{lead['price']} per portion. Spice level {lead['spice_level']}/5, about {lead['eta_minutes']} minutes. Which would you like?",
            "recommend",
            picks=options,
        )

    async def apply(self, operation, args, f, cart):
        try:
            await self.call(operation, **args)
        except Problem as e:
            if e.code not in ("REPLACE", "BUDGET"):
                raise
            action = REPLACE if e.code == "REPLACE" else OVERRIDE
            self.state["retry"] = dict(
                operation=operation,
                args=args,
                filters=f,
                action=action,
                revision=cart["revision"],
            )
            return self.reply(e.message, "permission", action=action)
        return await self.preview(
            {**f, "budget_override": args.get("budget_override", False)}
        )

    async def respond(self, text, selected_payment=None):
        try:
            return await self.turn(text, selected_payment)
        except Problem as exc:
            return self.reply(exc.message, "refuse", code=exc.code)
        except ValidationError:
            return self.reply(
                "Please check the amount and number of portions.", "clarify"
            )
