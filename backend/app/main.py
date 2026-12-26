import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from time import monotonic

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.routing import Route

from . import auth, chat, delivery, groups, transport
from .commerce import TOOLS, execute
from .db import Session, config, now
from .policy import Problem


@asynccontextmanager
async def lifespan(app):
    async with transport.manager.run():
        task = asyncio.create_task(delivery.cleanup())
        try:
            yield
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


app = FastAPI(title="Twiggy Commerce", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(groups.router)
app.include_router(delivery.router)
app.router.routes.append(
    Route("/mcp", transport.MCPRoute(), methods=["GET", "POST", "DELETE"])
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[config.web_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "MCP-Protocol-Version",
        "Mcp-Session-Id",
    ],
)
buckets = defaultdict(deque)


@app.middleware("http")
async def protect(request: Request, call_next):
    path = request.url.path
    if request.method not in ("GET", "OPTIONS", "HEAD"):
        origin = request.headers.get("origin")
        if (
            origin
            and origin != config.web_origin
            and not (
                config.app_env == "development"
                and origin in ("http://localhost:3000", "http://127.0.0.1:3000")
            )
        ):
            return JSONResponse({"message": "Origin not allowed."}, 403)
        if int(request.headers.get("content-length", "0")) > 65536:
            return JSONResponse({"message": "Request too large."}, 413)
        group, limit = (
            ("auth", 30)
            if path in ("/api/login", "/api/register")
            else ("issue", 150)
            if path in ("/api/eval/token", "/api/guest")
            else ("chat", 100)
            if path == "/api/chat"
            else ("commerce", 3000)
        )
        key = (request.client.host if request.client else "local", group)
        queue = buckets[key]
        t = monotonic()
        while queue and t - queue[0] > 60:
            queue.popleft()
        if len(queue) >= limit:
            return JSONResponse(
                {"message": "Too many requests. Please wait a minute."}, 429
            )
        queue.append(t)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-transform"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Accel-Buffering"] = "no"
    return response


@app.exception_handler(Problem)
async def error(request, exc):
    return JSONResponse(exc.data(), exc.status)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    e = exc.errors()[0]
    return JSONResponse(
        {
            "code": "INVALID",
            "message": " ".join(map(str, e["loc"][1:])) + " " + e["msg"],
        },
        422,
    )


@app.get("/health")
def health():
    with Session() as db:
        return {
            "status": "ok",
            "dishes": db.scalar(text("select count(*) from dishes")),
            "provider": config.llm_provider,
        }


@app.delete("/api/memory")
def forget(request: Request):
    with Session.begin() as db:
        auth.current(db, request, True).memory_since = now()
    return {"ok": True}


def operation(name, inputs):
    def handler(body: inputs, request: Request):
        return execute(auth.token_from(request), name, body.model_dump())

    return handler


for name, (fn, inputs, outputs, _) in TOOLS.items():
    app.add_api_route(
        "/api/" + name,
        operation(name, inputs),
        methods=["POST"],
        response_model=outputs,
        name=name,
        description=fn.__doc__,
    )
