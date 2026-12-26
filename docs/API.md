# HTTP and MCP API

The FastAPI service exposes REST endpoints and an authenticated MCP server. The Next.js app proxies `/api/*`, `/mcp`, and `/health` to the API so browser requests can use one origin.

| Local service | Default URL |
|---|---|
| Web app and same-origin proxy | `http://localhost:3000` |
| FastAPI and direct MCP | `http://127.0.0.1:8100` |
| PostgreSQL | `127.0.0.1:5439` |

Use the web origin for browser requests and the API origin for direct API clients. In production use the deployed HTTPS origins. FastAPI's interactive docs are at `/docs` on the API origin.

## Authentication and evaluation tokens

Browser sessions use an HttpOnly cookie. API and MCP clients may use `Authorization: Bearer <token>`. Every MCP request, including `tools/list`, requires a valid bearer token.

`POST /api/eval/token` accepts a `Profile` JSON object and returns `{"token":"..."}`. Profile fields include:

| Field | Type | Default / constraint |
|---|---|---|
| `name`, `address` | string | Empty; maximum lengths are enforced |
| `city` | string | `Bengaluru`; one of the six catalog cities |
| `diet` | string | `nonveg`; `veg`, `jain`, `eggetarian`, or `nonveg` |
| `allergens` | string array | Empty; supported aliases are normalized |
| `budget` | integer or null | Optional INR budget |
| `lat`, `lng` | number or null | Optional; both coordinates must be supplied together |

Each call creates a fresh isolated evaluation user. The token expires after two hours. This endpoint is for testing, not for issuing credentials to real customers. Never publish a token or paste it into a public issue.

Other account endpoints include `POST /api/guest`, `/api/register`, `/api/login`, `/api/logout`; `GET` and `PUT /api/profile`; and `GET`, `POST`, and `DELETE /api/assistant`. Account routes are owner-scoped. Registration and login use Argon2id password hashes and revocable JWT-backed database sessions.

## Required MCP tools

Connect to `/mcp` using Streamable HTTP and send the bearer header. Tool inputs and outputs are generated from the Pydantic schemas in `backend/app/contracts.py`.

| Tool | Purpose |
|---|---|
| `search_restaurants` | Filter restaurants and dishes by city, diet, allergens, budget, ETA, spice and other supported fields |
| `get_menu` | Read a restaurant's compatible menu |
| `add_to_cart` | Add a catalog dish, optionally with explicit swap or replacement consent |
| `view_cart` | Read the authenticated user's current cart |
| `preview_order` | Revalidate the cart and issue an expiring, single-use confirmation |
| `place_order` | Consume a valid confirmation and create a simulated order |
| `track_order` | Read the current owner-scoped order status |
| `cancel_order` | Cancel an eligible simulated order |

Additional tools include `update_cart_item`, `remove_from_cart`, `clear_cart`, `list_orders`, `get_preferences`, `plan_meal`, and `add_meal`. The same commerce registry is available through `POST /api/<tool_name>` for the web client.

### Example: issue a local evaluation token and list tools

```sh
BASE=http://localhost:3000
TOKEN=$(curl -fsS "$BASE/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}' |
  python -c 'import json,sys; print(json.load(sys.stdin)["token"])')
npx -y @modelcontextprotocol/inspector@2.20.0 --cli "$BASE/mcp" \
  --transport http --method tools/list \
  --header "Authorization: Bearer $TOKEN"
```

For the graphical Inspector, select Streamable HTTP, use the `/mcp` URL, set `Authorization` to `Bearer <token>`, then connect and list tools. A token is a credential; use only a disposable evaluation token for this exercise.

## Checkout contract

`preview_order` checks current catalog prices, stock snapshot, diet, allergens, budget and ETA in a database transaction. It returns an itemized quote, a random confirmation ID and an expiry. The ID is scoped to the user and cart revision, expires after five minutes, and is single-use.

`place_order` requires that ID. It locks the owner and confirmation, rechecks the current catalog and quote digest, then atomically consumes the confirmation, creates the order and clears the cart. Digital payment choices are test-only and require explicit approval; no payment credentials are collected and no funds move. Orders above ₹2,000 require a separate high-value acknowledgment. An ordinary budget override does not bypass dietary restrictions or request-specific caps.

Cart edits are transactional and retain explicit restrictions. Changing a quantity, profile, or cart invalidates an earlier preview. Failed validation rolls back the full edit.

## Other HTTP endpoints

| Endpoint | Purpose |
|---|---|
| `GET /health` | Readiness, seeded dish count and configured provider |
| `POST /api/chat` | Start or continue a chat; streams `chat`, `tool`, `delta`, and `done` events |
| `GET /api/chats`, `GET /api/chats/{id}` | Read owner-scoped conversation history |
| `GET /api/orders/{id}/events` | Stream owner-only order and route updates |
| `POST`, `DELETE /api/orders/{id}/rider` | Create or revoke an order-specific rider invitation |
| `POST /api/rider/connect`, `/location`, `/stop` | Pair and use the short-lived, write-only rider capability |
| `POST`, `DELETE /api/group/invite` | Create or revoke a limited single-use group invitation |
| `POST /api/group/menu`, `/add` | Browse and contribute a compatible item |
| `DELETE /api/memory` | Reset derived preference history |

Errors use a JSON `code` and `message`; validation errors return HTTP 422. The evaluation framework in `evals/contract.py` checks the required MCP tools and their schemas against a running service.
