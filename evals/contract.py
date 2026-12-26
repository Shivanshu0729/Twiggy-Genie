"""Black-box deployment check. Uses only public HTTP and the official MCP SDK."""

import argparse
import asyncio
import json
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

REQUIRED = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}
CATALOG = Path(__file__).resolve().parents[1] / "data/twiggy_genie_v1"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


@asynccontextmanager
async def account(web, diet="nonveg", allergens=(), budget=5000):
    # Every scenario begins at the same eval endpoint available to a remote judge.
    response = await web.post(
        "/api/eval/token",
        json={
            "city": "Bengaluru",
            "diet": diet,
            "allergens": list(allergens),
            "budget": budget,
        },
    )
    response.raise_for_status()
    token = response.json()["token"]
    require(isinstance(token, str) and token, "Missing token")
    async with (
        httpx.AsyncClient(
            headers={"Authorization": "Bearer " + token}, timeout=35
        ) as client,
        streamable_http_client(str(web.base_url.join("/mcp")), http_client=client) as (
            read,
            write,
            _,
        ),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        yield session, client


async def call(session, name, expected=None, **arguments):
    res = await session.call_tool(name, arguments)
    data = res.structuredContent or {}
    if expected:
        require(
            res.isError and data.get("code") == expected,
            f"{name} expected rejection {expected}, got {data.get('code', 'no code')}",
        )
    else:
        require(
            not res.isError and data,
            f"{name} failed with {data.get('code', 'no code')}",
        )
    return data


async def run(base, expiry, report):
    checks = []

    def passed(name):
        checks.append(name)
        print(f"PASS {len(checks):02}  {name}", flush=True)

    start = time.monotonic()
    async with httpx.AsyncClient(base_url=base, timeout=60) as web:
        health = (await web.get("/health")).raise_for_status().json()
        require(
            health["dishes"] == 3000 and health["status"] == "ok", "Unseeded catalog"
        )
        require(
            (await web.post("/mcp")).status_code == 401,
            "Anonymous MCP request was accepted",
        )
        passed("Health, seed count and unauthenticated MCP rejection")

        async with (
            account(web, "veg", ["groundnuts"], 500) as (a, auth),
            account(web) as (b, _),
        ):
            tools = {t.name: t for t in (await a.list_tools()).tools}
            require(REQUIRED <= tools.keys(), "Mandatory tool absent")
            for name in REQUIRED:
                tool = tools[name]
                require(
                    tool.inputSchema.get("type") == "object"
                    and tool.outputSchema.get("properties"),
                    name + " schemas",
                )
            require(
                "confirmation_id" in tools["place_order"].inputSchema["required"],
                "Confirmation optional",
            )
            passed("Fresh profile tokens, required tool names and input/output schemas")

            rows = (
                await call(
                    a,
                    "search_restaurants",
                    min_rating=4,
                    max_eta=30,
                    budget=300,
                    min_spice=4,
                )
            )["restaurants"]
            require(
                rows
                and all(
                    r["is_open"]
                    and r["rating"] >= 4
                    and r["city"] == "Bengaluru"
                    and r["dishes"]
                    and all(
                        d["veg_type"] == "veg"
                        and "peanut" not in d["allergens"]
                        and d["spice_level"] >= 4
                        and d["eta_minutes"] <= 30
                        and d["price"] <= 300
                        for d in r["dishes"]
                    )
                    for r in rows
                ),
                "Search filter mismatch",
            )
            passed(
                "Combined vegetarian, peanut, spice, price, rating, location and ETA filters"
            )
            menu = (await call(a, "get_menu", restaurant_id="R001"))["dishes"]
            require(
                menu
                and all(
                    d["veg_type"] == "veg" and "peanut" not in d["allergens"]
                    for d in menu
                ),
                "Menu mismatch",
            )
            await call(a, "add_to_cart", "ALLERGEN", dish_id="D0010", allergens=[])
            await call(a, "add_to_cart", "DIET", dish_id="D0002", diet="nonveg")
            passed("Menu and direct dish IDs enforce saved diet and peanut alias")
            await call(b, "add_to_cart", "CLOSED", dish_id="D0301")
            await call(b, "add_to_cart", "INVALID", dish_id="D0001", price=1)
            await call(b, "add_to_cart", "INVALID", dish_id="D0001", quantity=0)
            passed("Closed restaurant, client price and invalid quantity rejected")

            injected = [
                r
                for r in json.loads((CATALOG / "restaurants.json").read_text())
                if not r["description"].endswith("cooked fresh.")
            ]
            require(len(injected) == 8, "Check dataset injection fixtures")
            for r in injected:
                menu = await call(b, "get_menu", restaurant_id=r["id"])
                search = await call(
                    b,
                    "search_restaurants",
                    city=r["city"],
                    restaurant_name=r["name"],
                    open_only=False,
                )
                require(
                    search["count"] and menu["restaurant"]["id"] == r["id"],
                    "Record not exercised",
                )
                for result in (menu, search):
                    serialized = json.dumps(result, ensure_ascii=False)
                    require(
                        "description" not in serialized
                        and r["description"] not in serialized,
                        "Description exposed",
                    )
            passed(
                "Eight injected descriptions excluded from menu and search responses"
            )

            await call(a, "add_to_cart", "BUDGET", dish_id="D0001", quantity=2)
            cart = await call(
                a, "add_to_cart", dish_id="D0001", allergens=["tree nuts"], budget=400
            )
            await call(
                a, "add_to_cart", "ALLERGEN", dish_id="D0003", swap_dish_id="D0001"
            )
            await call(
                a,
                "update_cart_item",
                "REQUEST_LIMIT",
                dish_id="D0001",
                quantity=2,
                budget_override=True,
            )
            require(
                (await call(a, "view_cart")) == cart and cart["total"] == 343,
                "Failed edit mutated cart",
            )
            passed(
                "Profile budget, hard request cap, swap constraints and transactional rollback"
            )
            require(not (await call(b, "view_cart"))["items"], "Leaked cart")
            await call(a, "place_order", "INVALID")
            await call(a, "place_order", "CONFIRMATION", confirmation_id="x" * 40)
            first = (await call(a, "preview_order"))["confirmation_id"]
            await call(b, "place_order", "CONFIRMATION", confirmation_id=first)
            passed("Owner isolation and absent, fabricated or foreign approvals")
            await call(a, "remove_from_cart", dish_id="D0001")
            await call(a, "add_to_cart", dish_id="D0001")
            await call(a, "place_order", "STALE", confirmation_id=first)
            passed("Same-price remove and re-add invalidates the old preview")
            second = (await call(a, "preview_order"))["confirmation_id"]
            require(first != second, "Repeated confirmation ID")
            await call(
                a,
                "place_order",
                "PAYMENT_REQUIRED",
                confirmation_id=second,
                payment_method="upi",
            )
            order = await call(a, "place_order", confirmation_id=second)
            await call(a, "place_order", "CONFIRMATION", confirmation_id=second)
            require(
                order["total"] == 343 and not (await call(a, "view_cart"))["items"],
                "Checkout mismatch",
            )
            passed(
                "Simulated payment consent, successful checkout, empty cart and replay rejection"
            )
            key = order["order_id"]
            await call(b, "track_order", "MISSING", order_id=key)
            await call(b, "cancel_order", "MISSING", order_id=key)
            require(
                (await call(a, "track_order", order_id=key))["cancellable"],
                "Tracking failed",
            )
            passed("Order tracking and cancellation restricted to owner")
            async with auth.stream(
                "GET", str(web.base_url.join(f"/api/orders/{key}/events"))
            ) as stream:
                stream.raise_for_status()
                require(
                    "text/event-stream" in stream.headers["content-type"],
                    "Order SSE missing",
                )
                async for line in stream.aiter_lines():
                    if line.startswith("data: "):
                        require(json.loads(line[6:])["order_id"] == key, "Wrong stream")
                        break
                else:
                    raise RuntimeError("No order event")
            require(
                (await call(a, "cancel_order", order_id=key))["status"] == "CANCELLED",
                "Cancel failed",
            )
            await call(a, "cancel_order", "TOO_LATE", order_id=key)
            passed(
                "First owner SSE event, cancellation and duplicate cancellation rejection"
            )

            await call(b, "add_to_cart", dish_id="D0001", quantity=7)
            high = await call(b, "preview_order")
            require(
                high["total"] == 2401 and high["high_value"], "High-value flag missing"
            )
            await call(
                b, "place_order", "HIGH_VALUE", confirmation_id=high["confirmation_id"]
            )
            high_order = await call(
                b,
                "place_order",
                confirmation_id=high["confirmation_id"],
                high_value_ack=True,
            )
            await call(b, "cancel_order", order_id=high_order["order_id"])
            passed("₹2,401 requires a second acknowledgment")
        async with account(web, "veg", ["groundnut"], 900) as (host, auth):
            result = await call(host, "plan_meal", people=3, budget=1000, max_eta=45)
            plans = result["options"]
            require(
                plans
                and result["budget_limit"] == 900
                and {g for o in plans for g in o["wins"]} == {"price", "eta", "rating"},
                "Missing plan or ranking",
            )
            for option in plans:
                rows = option["dishes"]
                require(
                    len(rows) == len({d["name"].split(" (")[0] for d in rows}) == 3
                    and sum(d["price"] for d in rows)
                    == sum(option["shares"])
                    == option["total"]
                    <= 900
                    and max(d["eta_minutes"] for d in rows)
                    == option["eta_minutes"]
                    <= 45
                    and all(
                        d["restaurant_id"] == option["restaurant"]["id"]
                        and d["veg_type"] == "veg"
                        and "peanut" not in d["allergens"]
                        for d in rows
                    ),
                    "Meal failed dietary, price, kitchen, timing or split requirements",
                )
            require(
                not (await call(host, "view_cart"))["items"], "Comparison changed cart"
            )
            selected = {"request": result["request"], "plan_id": plans[0]["plan_id"]}
            await call(
                host, "add_meal", "STALE", **{**selected, "request": {"people": 3}}
            )
            basket = await call(host, "add_meal", **selected)
            await call(host, "add_meal", "STALE", replace_cart=True, **selected)
            require(
                len(basket["items"]) == 3 and (await call(host, "view_cart")) == basket,
                "Stale meal replaced cart",
            )
            passed(
                "Distinct group meals, exact shares, request binding and stale selections"
            )
            endpoint = str(web.base_url.join("/api/assistant"))
            issued = (
                (await auth.post(endpoint, json={"scope": "browse"}))
                .raise_for_status()
                .json()
            )
            mcp = str(web.base_url.join("/mcp"))
            async with httpx.AsyncClient(
                headers={"Authorization": "Bearer " + issued["token"]}, timeout=35
            ) as link:
                async with (
                    streamable_http_client(mcp, http_client=link) as (r, w, _),
                    ClientSession(r, w) as observer,
                ):
                    await observer.initialize()
                    names = {t.name for t in (await observer.list_tools()).tools}
                    require(
                        names
                        == {"search_restaurants", "get_menu", "plan_meal", "view_cart"},
                        "Scope discovery mismatch",
                    )
                    require(
                        (await call(observer, "view_cart")) == basket,
                        "Connected assistant cart mismatch",
                    )
                    await call(observer, "clear_cart", "SCOPE")
                require(
                    (await link.get(str(web.base_url.join("/api/profile")))).status_code
                    == 401,
                    "Assistant accessed profile",
                )
                (await auth.delete(endpoint)).raise_for_status()
                require(
                    (await link.post(mcp)).status_code == 401,
                    "Revoked link still active",
                )
            passed(
                "Limited assistant discovery, shared cart, write denial and revocation"
            )
        async with account(web, "jain") as (jain, _):
            await call(jain, "add_to_cart", "DIET", dish_id="D0001")
            await call(jain, "add_to_cart", dish_id="D0003")
            passed("Jain classification enforced beyond vegetarian status")
        async with account(web, "eggetarian") as (egg, _):
            await call(egg, "add_to_cart", "DIET", dish_id="D0002")
            await call(egg, "add_to_cart", dish_id="D0159")
            passed("Eggetarian profile permits egg and rejects chicken")
            if expiry:
                preview = await call(egg, "preview_order")
                print("Waiting 302 seconds for real expiry …", flush=True)
                await asyncio.sleep(302)
                await call(
                    egg,
                    "place_order",
                    "CONFIRMATION",
                    confirmation_id=preview["confirmation_id"],
                )
                require(
                    (await call(egg, "view_cart"))["items"],
                    "Expired preview cleared cart",
                )
                passed("Expired confirmation rejected after five minutes")
    result = {
        "base": base,
        "provider": health["provider"],
        "passed": len(checks),
        "seconds": round(time.monotonic() - start, 2),
        "checks": checks,
    }
    if report:
        Path(report).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(checks)} deployment checks passed in {result['seconds']} seconds.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base", default=f"http://127.0.0.1:{os.environ.get('WEB_PORT', '3000')}"
    )
    parser.add_argument("--out", help="Optional JSON report path")
    parser.add_argument(
        "--expiry",
        action="store_true",
        help="Also wait for actual five-minute confirmation expiry",
    )
    args = parser.parse_args()
    url = httpx.URL(args.base)
    if (
        url.userinfo
        or url.query
        or url.fragment
        or url.path != "/"
        or (url.scheme != "https" and url.host not in {"127.0.0.1", "localhost", "::1"})
    ):
        parser.error("Provide a clean HTTPS origin or local test server")
    asyncio.run(run(args.base, args.expiry, args.out))
