"""Find optimal, distinct-dish menus without enumerating every product of variants."""

from collections import defaultdict

from .policy import Problem, guard


def combinations(dishes, request):
    """One kitchen. For each partial size, cost, ETA and name match keep the best rating."""
    families = defaultdict(list)
    for dish in dishes:
        base = dish["name"].split(" (")[0].casefold()
        families[base].append(dish)
    if len(families) < request.people:
        return
    wanted = request.query.casefold()
    # Descending sizes prevent choosing two variants from the same family.
    states = [{} for _ in range(request.people + 1)]
    states[0][(0, 0, not wanted)] = (0, ())
    for variants in families.values():
        for size in range(request.people, 0, -1):
            for (cost, eta, found), (points, items) in states[size - 1].items():
                for d in variants:
                    key = (
                        cost + d["price"],
                        max(eta, d["eta_minutes"]),
                        found or wanted in d["name"].casefold(),
                    )
                    score = points + round(10 * d["rating"])
                    previous = states[size].get(key)
                    if previous is None or score > previous[0]:
                        states[size][key] = (score, (*items, d))
    for (cost, eta, found), (points, items) in states[-1].items():
        if found:
            yield cost, eta, points, items


def optimize(menus, profile, request):
    """No permission to relax a safety rule or change the cart. Diagnostics give scalar bounds only."""
    limits = [v for v in (profile.get("budget"), request.budget) if v is not None]
    cap = min(limits, default=None)
    deadline = request.max_eta
    choices = {}
    checked = matched = 0
    lowest = quickest = None
    eligible = 0
    for restaurant, dishes in menus:
        checked += 1
        compatible = []
        for dish, food in dishes:
            try:
                guard(dish, profile, request.model_dump())
            except Problem:
                continue
            if request.min_spice <= dish.spice_level <= request.max_spice:
                compatible.append(food)
        possible = False
        for total, eta, points, items in combinations(compatible, request):
            eligible += 1
            on_time = deadline is None or eta <= deadline
            in_budget = cap is None or total <= cap
            if on_time:
                lowest = total if lowest is None else min(lowest, total)
            if in_budget:
                quickest = eta if quickest is None else min(quickest, eta)
            if not (on_time and in_budget):
                continue
            possible = True
            for goal, rank in {
                "price": (total, eta, -points),
                "eta": (eta, total, -points),
                "rating": (-points, total, eta),
            }.items():
                if goal not in choices or rank < choices[goal][0]:
                    choices[goal] = (rank, restaurant, items, total, eta, points)
        matched += int(possible)
    options = {}
    for goal, (_, restaurant, items, total, eta, points) in choices.items():
        key = tuple(d["id"] for d in items)
        if key not in options:
            share, remainder = divmod(total, len(items))
            options[key] = dict(
                wins=[],
                restaurant=restaurant,
                dishes=list(items),
                total=total,
                eta_minutes=eta,
                average_rating=round(points / (10 * len(items)), 2),
                shares=[share + int(i < remainder) for i in range(len(items))],
            )
        options[key]["wins"].append(goal)
    reason = ""
    if not checked:
        reason = "No open restaurant matches this restaurant or cuisine in your delivery city."
    elif not eligible:
        reason = "No single kitchen has enough different dishes matching your food preferences."
    elif not options:
        if lowest is not None and cap == profile.get("budget"):
            reason = f"The lowest total is ₹{lowest} within your time limit, above your saved budget of ₹{cap}."
        elif lowest is not None:
            reason = f"The lowest total meeting the other conditions is ₹{lowest}, above your ₹{cap} limit."
        elif quickest is not None:
            reason = f"The fastest meal within budget takes {quickest} minutes, beyond your {deadline}-minute limit."
        else:
            reason = "No meal fits both limits. Try fewer people or review the time and budget."
    return dict(
        request=request.model_dump(),
        options=list(options.values()),
        restaurants_checked=checked,
        kitchens_matched=matched,
        budget_limit=cap,
        reason=reason,
    )
