"""Rehearse an external assistant handing a simulated cart to Genie. No shared credentials."""

import argparse
import asyncio
import json
import os

import httpx
from contract import ClientSession, account, call, require, streamable_http_client


async def chat(owner, base, text, chat_id=None):
    response = await owner.post(
        base + "/api/chat", json={"text": text, "chat_id": chat_id}
    )
    response.raise_for_status()
    events = {}
    for block in response.text.split("\n\n"):
        if block:
            event, data = block.splitlines()[:2]
            events[event[7:]] = json.loads(data[6:])
    return events["chat"]["id"], events["done"]


async def demonstrate(base, approve):
    async with (
        httpx.AsyncClient(base_url=base, timeout=40) as web,
        account(web, "veg", ["peanut"], 900) as (primary, owner),
    ):
        print("1. Fresh vegetarian profile in Bengaluru · no peanuts · ₹900 for three.")
        endpoint = base + "/api/assistant"
        key = (
            (await owner.post(endpoint, json={"scope": "cart"}))
            .raise_for_status()
            .json()["token"]
        )
        try:
            async with (
                httpx.AsyncClient(
                    headers={"Authorization": "Bearer " + key}, timeout=35
                ) as linked,
                streamable_http_client(base + "/mcp", http_client=linked) as (r, w, _),
                ClientSession(r, w) as assistant,
            ):
                await assistant.initialize()
                names = {t.name for t in (await assistant.list_tools()).tools}
                require(
                    "add_meal" in names and "place_order" not in names,
                    "Unexpected scope",
                )
                result = await call(assistant, "plan_meal", people=3, max_eta=45)
                print(
                    f"2. The assistant found {result['kitchens_matched']} matching kitchens."
                )
                for meal in result["options"]:
                    print(
                        "   "
                        + ", ".join(meal["wins"])
                        + f" · {meal['restaurant']['name']} · ₹{meal['total']} · {meal['eta_minutes']} min · {meal['average_rating']}/5"
                    )
                fastest = next(o for o in result["options"] if "eta" in o["wins"])
                require(
                    not (await call(primary, "view_cart"))["items"],
                    "Comparison wrote to cart",
                )
                cart = await call(
                    assistant,
                    "add_meal",
                    request=result["request"],
                    plan_id=fastest["plan_id"],
                )
                require(cart == await call(primary, "view_cart"), "Cart mismatch")
                await call(assistant, "preview_order", "SCOPE")
                print(
                    "3. The assistant added the fastest meal. Its attempt to start checkout was denied."
                )
        finally:
            (await owner.delete(endpoint)).raise_for_status()
        chat_id, preview = await chat(owner, base, "checkout")
        require(
            preview["kind"] == "preview"
            and preview["preview"]["items"] == cart["items"],
            "Genie saw the wrong items",
        )
        require(not (await call(primary, "list_orders"))["orders"], "Premature order")
        print(
            "4. Access revoked. Genie sees the same cart and waits for the account owner."
        )
        print("   " + preview["text"])
        if approve:
            _, result = await chat(owner, base, "Yes, place the order", chat_id)
            require(result["kind"] == "order", "Approval failed")
            key = result["order"]["order_id"]
            status = await call(primary, "track_order", order_id=key)
            require(status["total"] == cart["total"], "Order mismatch")
            cancelled = await call(primary, "cancel_order", order_id=key)
            print(
                f"5. Owner approved a test order · {status['status']} → {cancelled['status']}. No payment taken."
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base", default=f"http://127.0.0.1:{os.environ.get('WEB_PORT', '3000')}"
    )
    parser.add_argument(
        "--approve-demo",
        action="store_true",
        help="Explicitly approve and cancel one simulated order on this test account",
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
        parser.error("Use your own HTTPS site or a local test server")
    asyncio.run(demonstrate(args.base.rstrip("/"), args.approve_demo))
