import json
import logging
from contextlib import asynccontextmanager
from contextvars import ContextVar

import httpx
from fastapi import Request
from mcp import ClientSession, types
from mcp.client.streamable_http import streamable_http_client
from mcp.server import Server
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse

from .auth import ACCESS, verify
from .commerce import TOOLS, execute
from .db import Session, config
from .policy import Problem

server = Server("twiggy-commerce")
manager = StreamableHTTPSessionManager(
    server, stateless=True, max_request_body_size=65536
)
bearer = ContextVar("mcp_bearer")


def authenticate(token):
    with Session() as db:
        return verify(db, token, mcp=True).mcp_scope


class MCPRoute:
    async def __call__(self, scope, receive, send):
        req = Request(scope)
        auth = req.headers.get("authorization", "")
        token = auth[7:] if auth.lower().startswith("bearer ") else ""
        try:
            access = await run_in_threadpool(authenticate, token)
        except Problem as exc:
            return await JSONResponse(
                exc.data(), 401, headers={"WWW-Authenticate": "Bearer"}
            )(scope, receive, send)
        mark = bearer.set((token, access))
        try:
            await manager.handle_request(scope, receive, send)
        finally:
            bearer.reset(mark)


@server.list_tools()
async def list_tools():
    _, scope = bearer.get()
    return [
        types.Tool(
            name=name,
            description=fn.__doc__,
            inputSchema=inputs.model_json_schema(),
            outputSchema=outputs.model_json_schema(),
        )
        for name, (fn, inputs, outputs, _) in TOOLS.items()
        if scope is None or name in ACCESS[scope]
    ]


def error_result(data):
    return types.CallToolResult(
        isError=True,
        structuredContent=data,
        content=[types.TextContent(type="text", text=json.dumps(data))],
    )


@server.call_tool(validate_input=False)
async def call_tool(name, arguments):
    if name not in TOOLS:
        return error_result(
            {"code": "TOOL", "message": "Unknown tool. Use tools/list."}
        )
    try:
        return await run_in_threadpool(
            execute, bearer.get()[0], name, arguments, mcp=True
        )
    except Problem as exc:
        return error_result(exc.data())
    except ValidationError as exc:
        return error_result(
            {
                "code": "INVALID",
                "message": "Check tool arguments.",
                "fields": [str(e["loc"][0]) for e in exc.errors() if e["loc"]],
            }
        )
    except Exception:
        logging.exception("MCP operation failed")
        return error_result(
            {
                "code": "INTERNAL",
                "message": "Service unavailable. Check your cart or orders before retrying.",
            }
        )


@asynccontextmanager
async def client(token, url=None):
    async with (
        httpx.AsyncClient(
            headers={"Authorization": "Bearer " + token}, timeout=30, trust_env=False
        ) as http,
        streamable_http_client(url or config.mcp_url, http_client=http) as (
            read,
            write,
            _,
        ),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        yield session
