from itertools import combinations as brute_force

import pytest

from app.auth import eval_token
from app.commerce import execute
from app.contracts import MealRequest
from app.planner import combinations
from app.policy import Problem, Profile


def client(**profile):
    token = eval_token(Profile(**profile))["token"]
    return lambda name, **args: execute(token, name, args)


def test_dynamic_program_matches_complete_enumeration():
    menu = [
        {
            "id": str(i),
            "name": name,
            "price": price,
            "eta_minutes": eta,
            "rating": rating,
        }
        for i, (name, price, eta, rating) in enumerate(
            [
                ("Dosa", 100, 30, 4.1),
                ("Dosa (Large)", 110, 30, 4.9),
                ("Idli", 90, 20, 4.3),
                ("Idli (Combo)", 90, 20, 4.6),
                ("Pav", 100, 30, 4.8),
                ("Rice", 80, 10, 3.9),
            ]
        )
    ]
    for n in (1, 2, 3, 4, 5):
        req = MealRequest(people=n, query="dosa")
        expected = {}
        for subset in brute_force(menu, n):
            names = {d["name"].split(" (")[0] for d in subset}
            if "Dosa" not in names or len(names) < n:
                continue
            key = (
                sum(d["price"] for d in subset),
                max(d["eta_minutes"] for d in subset),
            )
            expected[key] = max(
                expected.get(key, 0), sum(round(d["rating"] * 10) for d in subset)
            )
        actual = {
            (price, eta): points for price, eta, points, _ in combinations(menu, req)
        }
        assert expected == actual


@pytest.mark.parametrize(
    "city", ["Bengaluru", "Mumbai", "Chennai", "Delhi", "Pune", "Hyderabad"]
)
def test_whole_menu_limits_and_splits(city):
    call = client(city=city, diet="veg", allergens=["peanut"], budget=1000)
    result = call(
        "plan_meal", people=3, diet="nonveg", allergens=["egg"], budget=1200, max_eta=60
    )
    assert result["budget_limit"] == 1000
    assert result["kitchens_matched"] <= result["restaurants_checked"]
    assert {goal for o in result["options"] for goal in o["wins"]} == {
        "price",
        "eta",
        "rating",
    }
    assert call("view_cart")["items"] == []
    for o in result["options"]:
        assert o["restaurant"]["city"] == city and o["restaurant"]["is_open"]
        assert len({d["name"].split(" (")[0] for d in o["dishes"]}) == 3
        assert (
            sum(o["shares"])
            == o["total"]
            == sum(d["price"] for d in o["dishes"])
            <= 1000
        )
        assert max(o["shares"]) - min(o["shares"]) <= 1
        assert max(d["eta_minutes"] for d in o["dishes"]) == o["eta_minutes"] <= 60
        for d in o["dishes"]:
            assert d["restaurant_id"] == o["restaurant"]["id"]
            assert d["veg_type"] == "veg" and not {"peanut", "egg"}.intersection(
                d["allergens"]
            )


def test_selection_owner_revision_filters_and_approval():
    call = client()
    result = call("plan_meal", people=2, budget=700, query="Dosa")
    best = result["options"][0]
    assert any("Dosa" in d["name"] for d in best["dishes"])
    args = {"request": result["request"], "plan_id": best["plan_id"]}
    for other, params in [(client(), args), (call, {**args, "request": {"people": 2}})]:
        with pytest.raises(Problem) as exc:
            other("add_meal", **params)
        assert exc.value.code == "STALE"
    cart = call("add_meal", **args)
    assert (
        cart["revision"] == 1
        and len(cart["items"]) == 2
        and cart["total"] == best["total"]
    )
    with pytest.raises(Problem):
        call("add_meal", **args, replace_cart=True)
    assert call("view_cart") == cart
    fresh = call("plan_meal", people=3, diet="veg")
    selected = dict(request=fresh["request"], plan_id=fresh["options"][0]["plan_id"])
    with pytest.raises(Problem) as exc:
        call("add_meal", **selected)
    assert exc.value.code == "REPLACE"
    assert call("view_cart") == cart
    old = call("preview_order")["confirmation_id"]
    assert len(call("add_meal", **selected, replace_cart=True)["items"]) == 3
    with pytest.raises(Problem):
        call("place_order", confirmation_id=old)
    assert not call("list_orders")["orders"]


def test_planner_diagnostics_never_relax_filters():
    call = client(diet="jain", allergens=["nuts"])
    for params in ({"budget": 1}, {"query": "chicken"}, {"max_eta": 1}):
        r = call("plan_meal", people=2, **params)
        assert r["reason"] and not r["options"]
    assert not call("view_cart")["items"]
