# How Twiggy Genie works

## Runtime

```mermaid
flowchart LR
  Browser[Browser] --> Web[Next.js App Router]
  Rider[Rider browser] -->|write-only location token| Web
  Browser -->|public street tiles| Map[OpenFreeMap]
  Web -->|same origin API and SSE proxy| API[FastAPI]
  API --> Auth[JWT and sessions]
  API --> Chat[Conversation controller]
  Chat --> Agent[Genie]
  Agent -->|read-only function planning| Model[Qwen, Gemini, Groq or OpenRouter]
  Agent --> Client[Official Python MCP client]
  Client -->|Bearer over HTTP| MCP[Streamable HTTP /mcp]
  External[External MCP client] --> MCP
  MCP --> Auth
  MCP --> Registry[Typed operation registry]
  API -->|direct customer actions| Registry
  Registry --> Policy[Commerce and guardrails]
  Policy --> DB[(PostgreSQL)]
  Auth --> DB
  Chat -->|owner-scoped chat state| DB
```

The frontend sends requests to its own origin. Next rewrites the API, health and MCP paths to FastAPI. An external client can also connect directly to the API host. Compression is disabled on the Next proxy because buffering delayed SSE events in a real Chromium test. The web app starts a guest session for browsing. Registration and login enter a separate account, without importing a previous guest cart.

The alternative single-container release runs the same two processes with one public Next listener. The private API receives the database and provider secrets. The web worker inherits only a small list of runtime variables. The startup script terminates both children if one fails so that a service manager can restart the image.

## Data model

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : holds
  USERS ||--o{ CONFIRMATIONS : requests
  USERS ||--o{ ORDERS : places
  ORDERS ||--o| RIDER_SIGNALS : scopes
  USERS ||--o{ CHATS : owns
  USERS ||--o{ INVITES : grants
  RESTAURANTS ||--o{ DISHES : offers
  RESTAURANTS ||--o{ INVITES : limits
  USERS {
    string id PK
    string email UK
    string password_hash
    json profile
    json cart
    int revision
    int memory_since
  }
  RESTAURANTS {
    string id PK
    string city
    string cuisine
    float lat
    float lng
    bool is_open
    string description
  }
  DISHES {
    string id PK
    string restaurant_id FK
    int price
    int prep_minutes
    int spice_level
    string veg_type
    bool jain_friendly
    json allergens
  }
  SESSIONS {
    string mcp_scope
    string id PK
    string user_id FK
    int expires
  }
  CHATS {
    string id PK
    string user_id FK
    json messages
    json state
    int version
  }
  CONFIRMATIONS {
    string id PK
    string user_id FK
    string digest
    int expires
    bool used
  }
  ORDERS {
    string id PK
    string user_id FK
    json summary
    string address
    json destination
    int created
    bool cancelled
  }
  RIDER_SIGNALS {
    string order_id PK, FK
    string token_hash UK
    bool paired
    int expires
    json point
  }
  INVITES {
    string id PK
    string user_id FK
    string restaurant_id FK
    int revision
    int expires
  }
```

See `backend/app/db.py` for all columns. Times are Unix seconds. Each cart maps official dish IDs to quantities and request restrictions. An order stores an immutable snapshot so catalog changes cannot rewrite a receipt. JSON keeps the single-restaurant aggregate small and makes row-level locking straightforward. This sacrifices database-level foreign keys on line items and makes item analytics harder. Every write resolves dish IDs from the catalog. Four Alembic revisions create the catalog/account schema, scoped MCP sessions, delivery destinations and rider signals, and group invitations.

## Identity and isolation

Registration hashes passwords with Argon2id. The JWT has audience, subject, expiration and a random session ID. Every authenticated operation checks the signature and the corresponding unexpired PostgreSQL session. Logout deletes that session. Website clients normally use an HttpOnly SameSite=Lax cookie with Secure enabled in production. Only requests originating from the explicitly configured HTTPS Cloud preview receive a Secure, HttpOnly, SameSite=None, Partitioned cookie for embedded browsing. The Cloud frontend build restricts embedding to trusted ChatGPT origins with CSP frame-ancestors. Other builds keep X-Frame-Options SAMEORIGIN. The separate evaluation endpoint creates a new user and two-hour bearer credential. The MCP route requires the Authorization header, including for discovery. It binds the verified token to the current request using a context variable. A tool rechecks it inside its database transaction and derives the owner there. Pydantic rejects extra fields such as user_id or a supplied checkout price.

```mermaid
sequenceDiagram
  actor B as Browser
  participant A as FastAPI
  participant D as PostgreSQL
  B->>A: POST /api/login (email and password)
  A->>D: Load account and active session
  A->>A: Verify Argon2id hash
  A->>D: Create revocable session
  A-->>B: Set HttpOnly session cookie
  B->>A: Authenticated request with cookie
  A->>D: Verify JWT and session row
  A-->>B: Owner-scoped response
  B->>A: POST /api/logout
  A->>D: Delete active session
  A-->>B: Clear cookie
```

Orders, confirmation lookups and chats always include the authenticated owner. Group ordering and GPS sharing use separate scoped capabilities. The link keeps a 256-bit random secret in the fragment. The server stores its digest, restaurant, host, cart revision and expiry. A guest may see the restaurant menu and add one portion with both profiles checked. The host never shares checkout, address, order or cart read permissions. The link expires in ten minutes, after any cart edit, on replacement or revocation, or on a successful contribution. Only one invitation can be active per host. A guest menu can include items incompatible with the host. The contribution endpoint rejects them without revealing which private restriction applied.

### Connecting an external assistant

A browser or ordinary bearer session can create, inspect and revoke a link with POST, GET and DELETE on /api/assistant. A link is a separate session with a 15-minute expiry, a distinct JWT audience and a server-side scope. Creating a link locks the owner row and revokes existing links. The ordinary profile, chat, REST commerce and account routes reject the assistant audience. Each MCP request validates its bearer. Discovery filters tool names and the transaction checks permissions again. Hiding tools is only a convenience. The enforcement occurs in execute even when the caller knows a forbidden name. The browser tests a connection via the official TypeScript client. The external Python demo verifies that a linked cart appears under the same owner in Genie.

```mermaid
sequenceDiagram
  actor C as MCP client
  participant R as Streamable HTTP /mcp
  participant S as Official MCP SDK
  participant X as Commerce registry
  participant D as PostgreSQL
  C->>R: Request with Authorization: Bearer token
  R->>D: Verify JWT, audience, expiry and session
  R->>S: Bind verified request capability
  C->>S: tools/list
  S-->>C: Typed schemas allowed by scope
  C->>S: tools/call(name, arguments)
  S->>X: Validate input schema and scope
  X->>D: Lock owner for writes; run policy and operation
  D-->>X: Commit or rollback result
  X-->>C: Structured MCP result or typed error
```

### Automatic delivery demonstration

The tracking component runs a 40-second preview when the authenticated route event reports no linked rider. It uses the pickup and the order’s destination or labelled city-centre estimate. The browser draws a small weighted grid from the street vectors already requested for the first map viewport. A shortest-path search favours road cells and permits short gaps to reach the actual pins. A preset bend connects the endpoints when tiles are unavailable. The path is illustrative and ignores traffic rules. No additional routing service receives the endpoints.

The marker follows cumulative distance along the path. The tab stores only playback timing and speed under the order ID in session storage. A refresh can resume a paused or running ride. Playback rates of 1×, 2× and 4× affect only the demonstration. Reaching the end offers replay. The server clock remains authoritative for status, ETA, cancellation and payment. Opening a live GPS invitation removes the demo marker. A stale live signal stays visibly paused until a new fix or disconnection. Cancellation or delivery removes the map and releases animation callbacks.

### Rider access and privacy

The customer creates an order-specific invitation. Its 256-bit random token travels in the URL fragment. Creating a replacement invalidates the previous capability. After a tap and browser permission, the rider exchanges it once for a new write-only token held in memory. The server stores only hashes. Issuance, pairing, location writes and cancellation lock the order first. Each write then checks the current capability, scope and expiry. A rider token cannot retrieve an address, customer identity or order. Use HTTPS, keep links private and exclude request bodies from logs. The device is selected by the customer. The app cannot authenticate a courier company or prove the accuracy of a device fix.

The sharing page requests a fresh fix about every six seconds in the foreground. Only the latest location and server timestamp are stored. The order owner receives a separate route event on the authenticated SSE connection. Private coordinates stay outside model calls, chat history and MCP results. Freshness expires after 30 seconds. Explicit stop, revocation and cancellation delete the signal. Closing a page attempts a final stop request. An offline device can leave its last point on the server until expiry, which is at most two hours from pairing or the simulated delivery time, whichever comes first. The API rejects expired credentials immediately and sweeps expired rows each minute. A saved customer destination remains part of that order.

Leaflet overlays the pickup, optional drop-off and fresh rider marker on OpenFreeMap data in the OpenMapTiles schema, based on OpenStreetMap. The customer browser requests public vector tiles for the visible map area. The map provider can infer the viewed region from tile requests. Tokens and exact coordinates are excluded from tile URLs. The frontend decodes and draws the streets locally. A map outage leaves the markers and distance usable.

```mermaid
sequenceDiagram
  actor O as Order owner
  actor R as Consenting rider device
  participant A as FastAPI
  participant D as PostgreSQL
  participant B as Owner browser
  O->>A: Create order-specific invitation
  A->>D: Store token hash, scope and expiry
  A-->>O: Return one-use link capability
  R->>A: Exchange link for write-only token
  A->>D: Rotate capability and pair to order
  R->>A: POST latest location
  A->>D: Check scope and expiry; store latest point
  B->>A: Authenticated order event stream
  A-->>B: Owner-only order and route events
  O->>A: Revoke, cancel or complete order
  A->>D: Delete or expire rider signal
```

## Agent and purchase flow

1. The chat controller locks the owner's conversation briefly and claims a version. A 90-second busy marker prevents concurrent turns. Messages are retained up to 60 per chat. No database transaction remains open across model calls.
2. The agent reads the cart through the official SDK. Exact approvals and routine edits follow explicit branches. A constrained Qwen completion selects a read tool and ranking. Hosted planners can also propose typed search fields. Explicitly parsed restrictions are merged with context. An empty or unclear request gets one question. The model never receives a checkout credential, full profile or restaurant description. Hosted providers receive the user's message and prior filters.
3. The agent requests search results through MCP. It either offers matching dishes, explains a missing match or edits a selection. A quantity change that exceeds a requested limit on a suggested dish triggers another search for the same dish and quantity. Replacement of a different restaurant's cart requires permission. Tool events carry only labels and small result fields.
4. The controller saves the response and state. A pending capability is encrypted using Fernet under a key derived from the server secret. It is excluded from chat messages. The server emits progressive text fragments and a final structured result. These are streamed server-rendered replies based on tool results. They do not expose the model's internal reasoning.
5. A full-message match is required for approval. Payment choices and high-value prompts preserve a pending approval. Other turns invalidate it unless a fresh preview is produced. An ordinary yes on an expensive preview requests an additional acknowledgment. A direct MCP client invokes place_order to approve.

```mermaid
flowchart TD
  U[User turn] --> P[Deterministic constraint extraction]
  P --> L{Hosted or local model enabled?}
  L -->|Yes| M[Propose a read tool and typed filters]
  L -->|No| R[Use parsed filters]
  M --> V[Validate and merge with hard constraints]
  R --> V
  V --> A{Exact pending approval?}
  A -->|No| C{Enough information?}
  C -->|No| Q[Ask one clarification]
  C -->|Yes| T[Call authenticated MCP read or cart tool]
  A -->|Yes| O[Call place_order with stored confirmation]
  T --> G[Server rechecks policy and catalog]
  G --> D{Checkout requested?}
  D -->|No| S[Explain structured tool result]
  D -->|Yes| H[Issue preview and request explicit approval]
```

```mermaid
sequenceDiagram
  actor U as Customer
  participant G as Genie
  participant M as MCP
  participant P as PostgreSQL
  G->>M: preview_order
  M->>P: Lock owner, read current catalog and validate
  M->>P: Save secret hash, cart digest and expiry
  M-->>G: Itemized quote + random ID
  G-->>U: Show exact total, items and ETA
  U->>G: Explicit approval
  G->>M: place_order with ID and required flags
  M->>P: Lock owner then matching confirmation
  alt Expired, used, changed or unsafe
    M-->>G: Reject and roll back
  else Valid snapshot
    M->>P: Consume ID, save order, clear cart and commit
    M-->>G: Receipt with order ID
    G-->>U: Live timeline
  end
```

Every quantity change includes explicit restrictions in the same transaction as the write. The cart retains the union of excluded allergens, the most restrictive diet and the minimum explicit spending and ETA limits. Removing a line or swapping the only dish cannot discard these restrictions. A stricter checkout preview also increments the revision. A new cart starts after clearing or an explicitly authorized replacement. The saved profile still applies. A failed validation rolls back the complete edit, including the revision.

```mermaid
sequenceDiagram
  actor U as Customer
  participant A as API or MCP operation
  participant D as PostgreSQL
  U->>A: Add, swap, remove or change quantity
  A->>D: Begin transaction and lock owner row
  A->>D: Read current catalog and stored cart restrictions
  A->>A: Validate diet, allergens, budget, ETA and consent
  alt Validation succeeds
    A->>D: Save cart and increment revision
    D-->>A: Commit
  else Validation fails
    A->>D: Roll back every write
    D-->>A: Cart and revision unchanged
  end
  A-->>U: Return structured cart or actionable error
```

The cart digest covers a canonical serialization of the itemized summary including the revision. Even changing a quantity and changing it back invalidates an old preview. Profile edits increment the same revision. A five-minute confirmation cannot be replayed. On placement the operation locks current catalog rows for reading, repeats eligibility and pricing, checks the digest, and commits consumption and order creation atomically. Other requests for this owner wait on the same row. A lost response can be recovered using list_orders.

## Comparing complete meals

The planner is a deterministic read tool. Explicit comparison requests route to it through the same authenticated MCP client as ordinary searches. It checks the full same-city catalog before computing combinations. It defaults to savory kitchens unless a dish, restaurant or cuisine is named. It uses one shared profile and applies the group’s stated exclusions to every dish. Missing, incompatible and closed records are excluded. A requested dish substring must occur at least once.

For each restaurant, group variants by the name before the parenthesized suffix. Process each family once. A dynamic programming state tracks the number of dishes, sum of prices, maximum ETA and whether the requested dish was included. Keep the highest summed rating at each state, in integer tenths. Any two paths at the same state have the same remaining families and future cost and time options. The lower-rated path cannot improve any of the three rankings. Descending iteration over group size prevents a second choice from the same family. The planner processes at most six places per table. Larger catalogs would need stronger pruning and query limits.

Minimize price, minimize ETA and maximize mean dish rating separately among feasible complete menus. Equal winners share one card. Splitting uses integer quotient and remainder. The first few shares receive one extra rupee until the sum equals the bill. If nothing fits, report aggregate bounds without adding a near miss. A fresh search can change the constraints only at the user’s request.

The plan ID fingerprints the owner, cart revision, normalized request and result. It grants no checkout rights. add_meal recomputes the comparison under the owner lock, matches the fingerprint, checks replacement permission, changes the cart once and verifies the locked menu snapshot. A stale result aborts the transaction. Only preview_order issues a checkout credential. See backend/tests/test_planner.py for an independent exhaustive comparison and all-city checks.

## Safety policy

- Vegetarian allows veg. Jain additionally requires jain_friendly. Eggetarian allows veg and egg. Nonveg permits all catalog diet labels. Both profile and request-level limits apply to the cart.
- Seven allergen classes have aliases. Generic nuts exclude peanut and tree nut. Unknown profile allergens are rejected and missing or unrecognized dish labels are blocked. An empty array means no listed allergens. There is no cross-contact guarantee. Natural language can miss uncommon wording, so important restrictions belong in the profile.
- Server-controlled integer INR prices determine totals. Request budget is a hard cap. An ordinary default can be exceeded only through explicit override flags. The extra high-value flag is required above ₹2,000 even after a default override. Cash on delivery is the default. Test UPI or card requires explicit approval after a preview. The payment choice and optional test reference are committed in the same transaction as the order and cart reset. A failed approval leaves the quote and cart available until expiry or revision. Receipt status follows the order, including void or simulated refund on cancellation. No payment is collected.
- Restaurant descriptions, including eight adversarial records, stay out of response schemas. Model proposals are limited to read operations. React renders plain strings. SQLAlchemy builds parameterized statements. Rate limits are per observed source IP and process. Trusted proxy configuration is important when many customers share one proxy.

```mermaid
flowchart LR
  Profile[Profile and request limits] --> Guard[Normalize and enforce diet and allergens]
  Catalog[Current dish and restaurant rows] --> Guard
  Guard --> Availability[Open snapshot and quantity]
  Availability --> Budget[Server price and total budget]
  Budget --> Revision[Cart revision and quote digest]
  Revision --> Confirmation[Owner, expiry and single use]
  Confirmation --> Ack[High-value acknowledgment]
  Ack --> Result[Commit order or reject]
```

## ETA and lifecycle

Travel is the ceiling of the Haversine distance in kilometres multiplied by 60/24, with a minimum two minutes. Earth radius is 6,371 km. The destination is the saved latitude and longitude, otherwise the corresponding city centre in policy.py. An address string is saved but not geocoded. Missing restaurant coordinates use 30 minutes of travel. Prep is the maximum prep time across lines, assuming parallel cooking, plus travel. Catalog is_open is authoritative for this snapshot. Hours are displayed as reference.

| Elapsed since persisted creation | State |
|---|---|
| Under 30 seconds | PLACED |
| 30–119 seconds | ACCEPTED |
| From 120 seconds until prep ends | PREPARING |
| Prep end through estimated journey | OUT_FOR_DELIVERY |
| At or beyond ETA | DELIVERED |

Cancellation is available only while placed or accepted. A persisted cancellation wins over the clock. The SSE endpoint rechecks an authenticated track_order call every three seconds, emits changes, and sends heartbeat comments otherwise. Reconnection reads the current status. No background timer is required to recover after a restart.

## Release trade-offs

This design prioritizes a small reproducible competition dataset. It loads up to 500 candidate dishes per city. A larger catalog merits indexed spatial queries and pagination in SQL. Account history returns the latest 50 orders and preferences consider 100 recent non-cancelled purchases. Clearing preferences changes the cutoff without deleting receipts. For higher concurrency use shared rate limiting, a bounded inference queue, and an event broker in place of per-stream polls. The optional CPU model currently serializes inference. Expired sessions, abandoned guest users and historical chats need a retention job before sustained public traffic. Configure TLS, restricted network access, backups, alerting and key rotation at the deployment provider.

```mermaid
flowchart LR
  Browser[Customer browser] --> Netlify[Netlify Next.js frontend]
  Netlify -->|HTTPS API_ORIGIN rewrite| API[FastAPI service]
  MCPClient[External MCP client] -->|HTTPS bearer /mcp| API
  API -->|TLS DATABASE_URL| PG[(Managed PostgreSQL)]
  API -->|Optional server-only key| LLM[Groq, Gemini or OpenRouter]
```

The alternative root Docker image serves Next.js and FastAPI from one public origin with an external PostgreSQL database. Compose maps local frontend, API and database host ports using `WEB_PORT`, `API_PORT`, and `DB_PORT`. Netlify hosts only the frontend; API and database credentials remain on backend services. No public deployment is verified yet.
