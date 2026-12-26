import asyncio
import base64
import hashlib
import json
import logging

from cryptography.fernet import Fernet
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import Field
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from .agent.genie import Genie
from .auth import current, token_from
from .contracts import PaymentMethod
from .db import Chat, Session, config, now
from .delivery import route_for
from .policy import Problem, Schema
from .transport import client

router = APIRouter(prefix="/api")
cipher = Fernet(
    base64.urlsafe_b64encode(
        hashlib.sha256(("chat:" + config.jwt_secret).encode()).digest()
    )
)


class Prompt(Schema):
    selected_payment: PaymentMethod | None = None
    text: str = Field(min_length=1, max_length=900)
    chat_id: str | None = Field(default=None, pattern="^[a-f0-9]{32}$")


def event(name, data):
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def owned(db, user, key, lock=False):
    stmt = select(Chat).where(Chat.id == key, Chat.user_id == user.id)
    chat = db.scalar(stmt.with_for_update() if lock else stmt)
    if not chat:
        raise Problem("MISSING", "Conversation not found.", 404)
    return chat


@router.get("/chats")
def history(request: Request):
    with Session() as db:
        user = current(db, request)
        return [
            dict(id=i, title=t)
            for i, t in db.execute(
                select(Chat.id, Chat.title)
                .where(Chat.user_id == user.id)
                .order_by(Chat.created.desc())
                .limit(50)
            )
        ]


@router.get("/chats/{key}")
def read(request: Request, key: str):
    with Session() as db:
        return owned(db, current(db, request), key).messages


def start(request, p):
    with Session.begin() as db:
        user = current(db, request)
        if p.chat_id:
            chat = owned(db, user, p.chat_id, True)
        else:
            chat = Chat(user_id=user.id, title=p.text[:55])
            db.add(chat)
            db.flush()
        if chat.state.get("busy", 0) > now():
            raise Problem("BUSY", "Wait for the current reply.", 409)
        state = dict(chat.state)
        if "approval" in state:
            state["approval"] = json.loads(cipher.decrypt(state["approval"].encode()))
        chat.state = {"busy": now() + 90}
        chat.version += 1
        chat.messages = chat.messages[-58:] + [dict(role="user", text=p.text)]
        return chat.id, chat.version, state


def finish(key, version, state, result):
    if "approval" in state:
        state["approval"] = cipher.encrypt(
            json.dumps(state["approval"]).encode()
        ).decode()
    with Session.begin() as db:
        chat = db.get(Chat, key, with_for_update=True)
        if chat.version == version:
            chat.messages = chat.messages + [dict(role="assistant", **result)]
            chat.state = state


@router.post("/chat")
async def chat(request: Request, p: Prompt):
    key, version, state = await run_in_threadpool(start, request, p)
    token = token_from(request)

    async def stream():
        queue = asyncio.Queue()

        def emit(name, data):
            queue.put_nowait((name, data))

        async def work():
            try:
                async with client(token) as mcp:
                    agent = Genie(mcp, state, emit)
                    result = await agent.respond(
                        p.text, selected_payment=p.selected_payment
                    )
            except Exception:
                logging.exception("Chat request failed")
                state.clear()
                result = {
                    "kind": "error",
                    "text": "I couldn’t reach the ordering service. Check your cart and orders before retrying.",
                    "tools": [],
                }
            await run_in_threadpool(finish, key, version, state, result)
            return result

        yield event("chat", {"id": key})
        task = asyncio.create_task(work())
        try:
            while not task.done() or not queue.empty():
                try:
                    name, data = await asyncio.wait_for(queue.get(), 0.04)
                    yield event(name, data)
                except TimeoutError:
                    pass
            result = await task
            for word in result["text"].split():
                yield event("delta", {"text": word + " "})
                await asyncio.sleep(0.012)
            yield event("done", result)
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.get("/orders/{key}/events")
async def watch(request: Request, key: str):
    token = token_from(request)
    await run_in_threadpool(lambda: validate(request))

    async def stream():
        last = previous_route = None
        while not await request.is_disconnected():
            async with client(token) as mcp:
                r = await mcp.call_tool("track_order", {"order_id": key})
                if r.isError:
                    yield event("unavailable", {})
                    break
                order = r.structuredContent
            if order["status"] != last:
                last = order["status"]
                yield event("order", order)
            else:
                yield ": heartbeat\n\n"
            if last in ("CANCELLED", "DELIVERED"):
                break
            try:
                route = await run_in_threadpool(route_for, token, key)
            except Problem:
                yield event("unavailable", {})
                break
            if route != previous_route:
                yield event("route", route)
                previous_route = route
            await asyncio.sleep(3)

    return StreamingResponse(stream(), media_type="text/event-stream")


def validate(request):
    with Session() as db:
        current(db, request)
