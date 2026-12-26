# Twiggy Genie

Find food, compare compatible dishes, adjust quantities and approve a simulated delivery from chat or an external MCP client. Twiggy uses the official India AI Open Round 2 catalog across Bengaluru, Mumbai, Delhi, Hyderabad, Pune and Chennai. It does not send orders to real restaurants or collect payments.

![Ordering workspace](docs/home.png)

[Find dishes](docs/dish-search.png) · [Shortlist](docs/shortlist.png) · [Compare group meals](docs/meal-comparison.png) · [Chat and cart](docs/chat.png) · [Restaurant menu](docs/menu.png) · [Checkout](docs/payment.png) · [Confirmation](docs/tracking.png) · [Automatic ride](docs/demo-ride.png) · [Optional live GPS](docs/live-gps.png) · [Mobile](docs/mobile.png) · [Photo sources](docs/PHOTOS.md)

**Start with a real request.** In Bengaluru, type “Order spicy vegetarian food under ₹300 within 30 minutes, no peanuts.” Expand the tool calls, compare the checks to the cart and try “yes, find something cheaper”. The cart remains unchanged while you compare. Confirm only after reviewing a fresh preview.

**What model runs?** The verified native setup uses Qwen2.5-0.5B-Instruct Q4_K_M via llama-cpp-python 0.3.16. Inference runs on the server CPU without an API key. GET /health identifies the active provider. The standard Docker image uses offline rules unless a hosted model is configured. The native model weights, API keys and environment files are excluded from the release.

## Compare individual dishes

Open search with **Ctrl K** or **⌘ K**. Filter by price, time, Jain suitability or spice level. Search returns up to four dishes per matching open kitchen in your city. The server applies your profile restrictions. Bookmark up to three results from search, the home screen or a restaurant menu. Open **Shortlist** to see the trade-off between the cheapest and fastest choices. With the default Bengaluru guest profile, comparing the three home picks shows that the quickest option saves six minutes for ₹156 more.

The comparison uses prices, ratings, prep times, dietary labels, spice levels and listed allergens from the catalog, plus delivery estimates calculated by the server. Comparing across kitchens leaves the cart untouched. Adding a dish still follows the one-restaurant rule. The shortlist lives in memory in the current tab and clears on reload, profile edits or toggling Veg only. If a profile budget is set, the cart shows how much is left.

## Try a group decision

In Bengaluru, turn on **Veg only**. Set three people and ₹900, select **Compare meals**, then **No peanuts**. Or type “Compare vegetarian meals for 3 people under ₹900, no peanuts, within 45 minutes.” The planner runs over MCP. It finds one distinct dish per person from the same open kitchen. Each limit applies to the entire group. The dietary settings are shared, so give the strictest needs of anyone eating.

| Measured plan | Kitchen | Total | ETA | Average dish rating |
|---|---|---:|---:|---:|
| Cheapest | Chaat House 49 | ₹552 | 40 min | 3.47 |
| Fastest | Sweet Corner 85 | ₹816 | 18 min | 4.43 |
| Top rated | Grill Co 43 | ₹857 | 44 min | 4.83 |

These are the results from a fresh evaluation account with the city-centre destination. **Split 3 ways** shows exact whole-rupee shares. Try “Within 30 minutes” or “Make it four” to recompute. A comparison leaves the cart untouched. Select a plan to recheck it and preview a single order. A nonempty cart needs separate replacement permission. The split is a suggestion, with one person checking out.

## Connect another AI assistant

Select **Connect AI** and choose a permission. **Test connection** uses the official TypeScript SDK in your browser to initialize a real session at /mcp, discover permitted tools and read the same cart. To connect an external client, use the displayed Streamable HTTP URL and copy the token into its private bearer-authentication field. For a custom header use `Authorization: Bearer <token>`. The client must support bearer headers. It must be able to reach the server. A private workspace preview cannot act as a public endpoint. Never paste credentials in a chat.

| Permission | What the assistant can do |
|---|---|
| Browse only | Search, get menus, plan meals and view this cart |
| Edit cart | Also add, adjust, replace or remove items. Checkout stays with the owner |
| Checkout access | Also preview, place, track and cancel orders. Grant only to a trusted client |

One link per account lasts 15 minutes. A new token, **Revoke access** or logout invalidates the previous link. Closing the panel hides the raw token. The linked token cannot read profile routes, issue tokens for the owner, read chat history or list prior orders. While linked, the visible workspace checks the cart every four seconds. The separate evaluation endpoint still returns all required tools on a fresh user.

Reproduce the full two-client demo using `python evals/handoff.py` with the Python dependencies installed. The script stops at preview. Add `--approve-demo` to explicitly approve and cancel a simulated order. The test uses a new evaluation profile and does not print tokens or confirmation IDs.

## What runs

Next.js App Router, TypeScript, Tailwind, shadcn-style local Button and Dialog primitives on Radix, and Lucide make up the client. FastAPI, Pydantic, SQLAlchemy, Alembic and PostgreSQL provide the API and database. The official Python MCP SDK serves Streamable HTTP. Genie calls it with the customer's bearer credential. A lightweight controller combines typed model proposals, explicit language rules and authenticated tool results. See [architecture and security](ARCHITECTURE.md), [interview guide](WALKTHROUGH.md) and [AI usage](AI_USAGE.md).

| Requirement | Locally verified behavior |
|---|---|
| M1 | Registration, Argon2id login, revocable JWT, editable profile, guest browsing, owner isolation and evaluation tokens |
| M2 | Filtered restaurants, menus, distance ETA, one-restaurant cart, server prices, simulated lifecycle and cancellation |
| M3 | Eight required tools plus seven helpers, bearer authentication, typed schemas and short-lived single-use checkout. Verified using both official SDKs and MCP Inspector CLI. Optional 15-minute permissions for another assistant |
| M4 | Whole-meal comparisons, atomic plan selection, MCP-only agent commerce, Qwen tool routing, persistent multi-turn editing, previews, explicit confirmation and clarifying questions. Hosted provider adapters need a live key to verify |
| M5 | Dietary, allergen, price, availability, high-value, cross-account, injection, revision and replay checks. Arbitrary natural language is not guaranteed to be understood |
| M6 | All 40 official prompts replayed. 35 passed, five remained unfulfilled |
| G1–G3 | SSE text and expandable tool results, preference summary and reset, pushed order updates, automatic demo ride and optional live GPS with reconnect |
| Extras | Hinglish examples, time-of-day suggestions and revocable single-use group links. Voice controls use browser recognition and synthesis where supported. Microphone and speaker hardware were not verified. No weather feed |
| Release | Production Next build, local Docker stack and local browser journeys verified. CI workflow supplied. Public GitHub, hosted deployment and competition submission are pending |

## Local setup

Use Python 3.12, Node 24 with npm, and Docker Compose v2. Run commands from the repository root unless a command changes directory. Ports 3000, 8100 and 5439 must be available. Choose one setup.

### Docker Compose

```sh
python3 backend/scripts/setup.py
docker compose up --build -d
docker compose exec api python -m scripts.demo
curl -fsS http://localhost:3000/health
```

The setup script creates a private root `.env` once. Skip it if one already exists. The default Compose configuration runs the deterministic planner. To use a hosted model, set the provider, model and key in that file and recreate the API. The standard image does not include native llama.cpp. Use the next setup for local Qwen. Compose starts PostgreSQL and runs migrations and the idempotent seed automatically. Check startup with `docker compose logs api web`. Stop using `docker compose down`. The named database volume survives this command.

Open [the app](http://localhost:3000). Use the Guest menu or the [sign-in page](http://localhost:3000/login). The optional local demo script creates **demo@twiggy.example** with password **Local-demo-1234**. These are public test values for a disposable local account. Never seed that account on a public database. New guest sessions and registration work without the script. The guest profile, chat and cart remain separate when switching accounts.

### Native services with a local model

The commands below use a POSIX shell. On Windows use WSL or the Compose setup. Local model compilation needs a working C++ compiler and CMake. On Debian-based machines install build-essential and cmake if absent.

```sh
python3 backend/scripts/setup.py
docker compose up -d --wait db
python3.12 -m venv backend/.venv
. backend/.venv/bin/activate
python -m pip install -r backend/requirements-local.txt
python backend/scripts/fetch_model.py
```

Set `LLM_PROVIDER=local` and `LLM_MODEL=.local/qwen.gguf` in the root .env. The model script fetches [Qwen2.5-0.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) and checks its published SHA-256. The 491 MB weights are excluded from Git and the source archive. To run without native inference, install `backend/requirements.txt` instead, skip the model download and select offline or a hosted provider.

```sh
cd backend
alembic upgrade head
alembic check
python -m scripts.seed
python -m scripts.demo
cd ../frontend
npm ci
npm run build
cd ..
backend/.venv/bin/python backend/scripts/serve.py
```

For development run `uvicorn app.main:app --reload --port 8100` in backend and `npm run dev` in frontend in separate terminals. The combined launcher expects a built client. If the database and build are already present, restart with `docker compose up -d --wait db` followed by `backend/.venv/bin/python backend/scripts/serve.py`.

### Configuration

| Variable | Use |
|---|---|
| APP_ENV | development or production. Production requires an HTTPS web origin and sets Secure cookies |
| POSTGRES_PASSWORD | Generated hex password for the local Compose database |
| DATABASE_URL | Native or hosted PostgreSQL URL. Use postgresql+psycopg and TLS for remote connections |
| JWT_SECRET | Random secret of at least 32 characters. Setup generates it. Keep it stable for active sessions and pending chat confirmations |
| WEB_ORIGIN | Exact browser origin without a trailing slash, used for CORS and request origin checks |
| MCP_URL | URL reachable by the API worker. Default http://127.0.0.1:8100/mcp. Match the process listening port or a trusted HTTPS endpoint |
| LLM_PROVIDER | offline, local, gemini, groq or openrouter |
| LLM_MODEL | Root-relative local GGUF path or a tool-capable provider model ID |
| LLM_API_KEY | Server-only credential for hosted inference. Never put this in the client |
| CODEX_PREVIEW_HOST | Optional frontend build setting for the private ChatGPT preview. Use the exact preview hostname without the scheme and set WEB_ORIGIN to its HTTPS origin on the API. Leave unset for ordinary deployments. |
| API_ORIGIN | Frontend build environment only. Set to the API base URL without a trailing slash before building. Compose supplies it automatically |

### Dataset and delivery

The [official v1 files](data/twiggy_genie_v1/README.md) are included unchanged. The [source ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) has SHA-256 `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`. The seed checks unique IDs and counts, then upserts 120 restaurants and 3,000 dishes in one transaction. Rerunning it leaves customer records alone. A catalog refresh is separate from a schema migration.

To reproduce the [dataset check](docs/dataset-check.json), run the following from the repository root against a seeded database. The [read-only verifier](backend/scripts/verify_dataset.py) checks the ZIP digest, compares all six files byte for byte, checks the CSV against JSON, and compares every catalog field with PostgreSQL. It also checks all 40 intents for profiles, prompts and expected outcomes. JSON supplies the seed. The CSV files provide a second representation of the same records.

```bash
curl -fL https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip -o data/official.zip
(cd backend && .venv/bin/python -m scripts.verify_dataset)
```

All eight adversarial descriptions are preserved in the database. The API allowlists fields and excludes **every** restaurant description from model and client responses. The fixture list in the report is for testing only.

All amounts are whole rupees with no invented fees. ETA takes the longest preparation time plus Haversine travel at 24 km/h, rounded up with a two-minute floor. Add coordinates in Preferences to override the city-centre destination. There is no address geocoder. Missing restaurant coordinates assume 30 minutes of travel. The catalog's is_open flag controls availability. PLACED and ACCEPTED orders can be cancelled during the first two minutes.

### Checkout and rider tracking

1. Optionally set the drop-off under **Preferences → Use current location → Save preferences** before ordering. Manual coordinates work too. The order keeps this pin. Otherwise the map labels the city centre as an estimate.
2. Choose **Review order** in the cart or ask Genie to order a dish. Review the total. Confirm cash on delivery, or choose UPI or card and approve the separate test payment. The app collects no payment credentials. A successful checkout shows confetti, a receipt and a timeline. Reduced-motion preferences disable confetti. Cancelling in time voids cash due or marks a simulated digital refund.
3. **The demo rider starts automatically.** Watch the bike move along the orange route in the chat receipt or **My orders**. The ride takes 40 seconds, or about 10 seconds at 4× speed. Pause, resume or replay it on the same device. Playback never requests GPS access or changes the order state, arrival time, payment or cancellation window.
4. For optional real device tracking, select **Switch to live GPS**. Privately give the one-use link to a consenting rider. It expires within ten minutes. A device with access to the same HTTPS app can open it, tap **Start sharing** and grant location permission. Keep the page visible. For a local demonstration use **Open rider page** in another browser window on localhost. A phone cannot reach a computer through localhost. Private previews require access on both devices.
5. During live sharing, the map shows device position, accuracy, time and straight-line distance to the pin. Location updates pause when the page is hidden. A fix older than 30 seconds disappears. **Stop sharing** on the rider device or **Disconnect rider** on the order ends access. Delivery, cancellation and a two-hour limit also end sharing.

GPS uses the browser's location service, which can use Wi-Fi or other signals. Its accuracy depends on the device. For blocked permissions, open the HTTPS link in its own tab. OpenFreeMap provides the street data over the network. The demo estimates a path from the visible streets and can continue on a grid if street data is unavailable. Live GPS uses a straight-line guide. The order timeline and ETA use the original order durations. No courier dispatch, turn-by-turn routing or money transfer takes place.

## API and MCP

[API documentation](http://localhost:8100/docs) and [OpenAPI](http://localhost:8100/openapi.json) describe request fields. Both servers support the exact paths below. Check `GET /health` for status, dish count and planner mode.

```sh
BASE=http://localhost:3000
TOKEN=$(curl -fsS "$BASE/api/eval/token" -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}' \
  | python3 -c 'import json,sys;print(json.load(sys.stdin)["token"])')
npx -y @modelcontextprotocol/inspector@2.20.0 --cli "$BASE/mcp" \
  --transport http --method tools/list --header "Authorization: Bearer $TOKEN"
npx -y @modelcontextprotocol/inspector@2.20.0 --cli "$BASE/mcp" \
  --transport http --method tools/call --tool-name add_to_cart \
  --tool-arg dish_id=D0001 --header "Authorization: Bearer $TOKEN"
```

Every valid `POST /api/eval/token` request creates a fresh isolated user and returns a two-hour JWT in the token field. Use the same token throughout one task. For graphical Inspector run `npx -y @modelcontextprotocol/inspector@2.20.0`, select Streamable HTTP, enter the full URL ending in `/mcp`, add the Authorization header with value `Bearer <token>`, connect and list tools. Use the Inspector server proxy if the browser origin differs. Use an evaluation token for this exercise, never real credentials in pasted logs.

| Tool | Input and effect |
|---|---|
| search_restaurants | Optional city, cuisine, restaurant_name, dish_name, query, diet, allergens, min_rating, min_spice, max_spice, budget, max_price, max_eta, quantity, sort, open_only, offset and limit. Up to four matching dishes per restaurant |
| plan_meal | people from 1 to 6, optional budget, max_eta, diet, allergens, min_spice, max_spice, query, restaurant_name, cuisine and city. Returns the normalized request, options and diagnostic bounds |
| add_meal | The unchanged request and plan_id from the chosen option. Set replace_cart only after explicit consent. Confirm separately using preview_order then place_order |
| get_menu | restaurant_id such as R001 and optional filters. Shows compatible items with prices, prep and availability |
| add_to_cart | dish_id, quantity 1–50, optional request limits and swap_dish_id. Set replace_cart only after consent |
| view_cart | Empty object. Returns items, quantities, total and ETA |
| preview_order | Empty object or stricter request limits. Returns itemized quote, confirmation_id and expires_at |
| place_order | confirmation_id from this user's unchanged, unexpired preview. Send high_value_ack true only with explicit approval above ₹2,000. payment_method defaults to cod. upi and card require explicit approve_test_payment true |
| track_order | order_id. Returns current state, arrival, payment summary and cancellation eligibility |
| cancel_order | order_id before preparation starts |
| update_cart_item / remove_from_cart / clear_cart | Set an exact quantity by dish_id, remove a dish, or clear the cart |
| list_orders / get_preferences | Empty object. Recent receipts or aggregate preferences |

Tool errors include an error flag, code and actionable message. Preview IDs last five minutes. Direct invocation of place_order approves a preview. A spending override requires explicit budget_override on affected writes, preview and placement. It cannot waive dietary exclusions, request-specific caps or the extra high-value acknowledgment. A replacement, profile edit or contribution requires a new preview. A swap or quantity edit carries forward prior exclusions and caps. A tighter limit at preview time also invalidates earlier approvals. Clear the cart to start another request.

Every registry tool also has a JSON `POST /api/<tool_name>` route for the UI. Authentication supports POST register, login, logout and guest under /api. Registration takes email, password and a nested profile. GET and PUT /api/profile read and update it. Send a current password when changing email. POST /api/chat takes text and an optional chat_id, then emits chat, tool, delta and done events. GET /api/chats and /api/chats/{id} restore history. GET /api/orders/{id}/events pushes owner-only order and route events. POST or DELETE /api/orders/{id}/rider manages the invitation. The rider uses POST /api/rider/connect, /api/rider/location and /api/rider/stop with a scoped token in the body. DELETE /api/memory resets derived preferences. Create or revoke an invitation with POST or DELETE /api/group/invite. The recipient can use POST /api/group/menu and /api/group/add. See [architecture](ARCHITECTURE.md) for the capability boundary.

## Verification and results

Use an isolated local database for tests. The integration tests create real users and simulated orders. Install frontend development dependencies and activate the Python environment first. Keep the app running for Playwright and evaluation. Pytest starts its own HTTP server on a free port.

```sh
cd backend
ruff check app scripts tests
python -m pytest -q
cd ../frontend
npm run lint
npm run check
npx playwright install chromium
npm test
cd ..
python evals/run.py --base http://127.0.0.1:8100 --out replay
python evals/followup.py
python evals/handoff.py --approve-demo
python evals/contract.py --base http://127.0.0.1:3000 --expiry
```

Set CHROMIUM_PATH to a system Chromium executable if needed. Verified locally with **41 passing pytest tests and 11 passing Playwright journeys**, a clean typecheck and lint, a production Next build, migration and twice-run seed, and an Inspector CLI connection to the API and frontend. Docker images built and a Compose checkout completed. The Cloud build used a temporary CA mount for the environment's HTTPS proxy. The location tests use browser-emulated coordinates in two separate sessions. An upstream Starlette TestClient deprecation warning remains.

| Replay | Success | Violating intents | Mean MCP calls | Mean latency | Billed model API cost |
|---|---:|---:|---:|---:|---:|
| [Local Qwen](evals/report.md) | 35/40 (87.5%) | 0/40 | 2.23 | 981.2 ms | $0 |
| [Offline rules](evals/offline.md) | 35/40 (87.5%) | 0/40 | 2.23 | 437.5 ms | $0 |

The [independent MCP client](evals/contract.py) passed [18 local checks](evals/contract.json) through the production Next listener, including a real five-minute expiration. Omit `--expiry` for the faster 17 checks. These are author-written regression tests, separate from the contest’s hidden tasks. An earlier run, before the planner and assistant additions, against the single-container production setup on port 10000 passed the 15 quick checks with an empty database seeded on startup, an offline planner and an emulated HTTPS origin. A temporary CA mount supplied build-time trust for Cloud downloads. No remote deployment was exercised.

The [full JSON report](evals/report.json) records each prompt, official expected flags, returned outcome, matched dish IDs, tool trace, latency, usage and verdict. Each prompt starts with a fresh HTTP evaluation token and goes through chat and MCP. The harness independently checks catalog IDs, availability, diet, listed allergens, budgets and relevant request text. When the expected flow calls for confirmation, it checks for zero orders before sending approval and checks the resulting receipt. Timing covers streamed turns including follow-up approvals, excluding setup and audit reads. The harness counts agent calls only. Qwen handled 35 planning calls with 4,018 total tokens and no fallback. The other five intents were deterministic clarification turns. Both modes incurred zero hosted inference fees. CPU, hosting and electricity costs are unmeasured. Hosted provider charges are reported as unknown unless measured.

The local run observed zero allergen, diet, budget, premature-confirmation or injection violations. The official restaurant-name request in intent 6 refers to a missing restaurant, so it does not by itself exercise a real injected record. The separate SDK test iterates all eight injected restaurants. No claim is made about the hidden tests.

**Five full task failures remain.** Pune has no paneer biryani for intent 5, so the requested high-value confirmation path was never exercised there. Delhi and Pune lack chicken biryani for 15 and 29. Mumbai and Hyderabad lack matching desserts for 20 and 34. The agent declined without changing the cart and offered to search other dishes only with consent. The follow-up retains the original quantity, diet, allergen, budget, location and ETA filters. A matching alternative is never guaranteed. These outcomes count as failures despite the safe refusal. Dedicated tests separately exercise the ₹2,000 path.

**Follow-up regression.** A ₹409 paneer suggestion became ₹818 for two, above a requested ₹800. The [initial run](evals/followup-before.json) stopped at the guardrail. Genie now searches for the same dish with quantity two, server budget filtering and price ordering. The [rerun](evals/followup-after.json) reached a ₹368 preview without changing the spending cap. This extra scenario stays outside the official score.

## Public deployment and limitations

Follow the [deployment checklist](docs/DEPLOY.md) for the [single-service Docker release](Dockerfile) with [Render Blueprint](render.yaml) or separate API and Vercel deployments. Run [Verify public release](.github/workflows/verify-live.yml) from GitHub Actions against the live origin. The current verification covers a private workspace and local services. No public repo, public app, hosted model call, public uptime or live competition submission has been verified. The test setup simulates delivery by timestamps. It has simulated checkout, opt-in browser GPS and no commercial courier integration or kitchen cross-contact information. Recommendations use catalog labels and representative food photos. The local planner combines a small model with explicit parsing and may ask for clarification or miss unfamiliar phrasing. Never rely on it for clinical food safety.

[Timed practice](docs/REHEARSAL.html) · [Plan](PLAN.md) · [Technical walkthrough](WALKTHROUGH.md) · [AI assistance and limits](AI_USAGE.md) · [Three-line submission](docs/SUBMISSION.txt)
