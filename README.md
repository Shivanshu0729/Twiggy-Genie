# Twiggy Genie

Twiggy Genie is a food-ordering application for exploring a restaurant catalog through search or conversation. It carries dietary, allergen and budget constraints from recommendations through checkout. The assistant can interpret a request; server-side commerce operations own catalog facts, cart changes and order approval.

![Twiggy Genie ordering workspace](docs/screenshots/home.png)

[Mobile](docs/screenshots/mobile.png) · [Group meal comparison](docs/screenshots/meal-comparison.png) · [Dish shortlist](docs/screenshots/shortlist.png)

[![CI](https://github.com/Shivanshu0729/Twiggy-Genie/actions/workflows/ci.yml/badge.svg)](https://github.com/Shivanshu0729/Twiggy-Genie/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Next.js 16.5.3](https://img.shields.io/badge/Next.js-16.5.3-000000?logo=next.js&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

## Features

- Search restaurants and dishes by city, cuisine, price, delivery estimate and dietary needs.
- Refine multi-turn conversations in English or supported Hinglish, or browse and shortlist dishes directly.
- Compare group meals by price, rating or delivery estimate before choosing a plan for the cart.
- Preserve dietary, listed-allergen, budget and delivery-time constraints across cart edits.
- Review an itemized quote before ordering. Approval is explicit, expires after five minutes and is single-use.
- View simulated delivery progress, run the local demo rider, or optionally share browser location.
- Connect MCP-compatible clients to scoped commerce tools over Streamable HTTP.

The model does not set prices or authorize purchases. It can help interpret intent, while the API validates requested actions against the catalog, user, cart and checkout rules. Inference can use Groq, a local Qwen model through llama.cpp, or deterministic offline rules.

## Technology

| Area | Stack |
|---|---|
| Web | Next.js App Router, React, TypeScript, Tailwind CSS |
| API and data | FastAPI, Pydantic, SQLAlchemy, Alembic, PostgreSQL 16 |
| Assistant integration | Python MCP SDK and Streamable HTTP |
| Model options | Groq, local Qwen via llama.cpp, offline rules |
| Verification | Pytest, Playwright, MCP contract checks, GitHub Actions |

## Architecture

```mermaid
flowchart LR
  Browser[Browser] -->|same-origin API and chat stream| Web[Next.js]
  Web --> API[FastAPI]
  External[External MCP client] -->|bearer token| MCP[/MCP endpoint/]
  API --> Agent[Assistant orchestration]
  Agent --> Model[Groq, local Qwen or offline rules]
  Agent --> MCP
  API --> Commerce[Shared commerce operations]
  MCP --> Commerce
  Commerce --> Guardrails[Validation and confirmation]
  Guardrails --> DB[(PostgreSQL)]
```

The browser and MCP tools share commerce operations. The assistant does not bypass server validation. See [ARCHITECTURE.md](ARCHITECTURE.md) for request, authentication and order flows.

## Quick start

Install Docker Desktop with Compose v2. From PowerShell, clone the repository and start the stack:

```powershell
git clone https://github.com/Shivanshu0729/Twiggy-Genie.git
cd Twiggy-Genie
py -3 backend\scripts\setup.py
docker compose up --build -d
docker compose exec api python -m scripts.demo
```

On macOS or Linux, use `python3 backend/scripts/setup.py`. The setup script creates `.env` once with local database and JWT secrets and does not overwrite an existing file. Compose starts PostgreSQL, applies migrations and seeds the catalog. Open `http://localhost:3000`; stop the stack with `docker compose down`, which preserves the database volume.

| Service | Default address |
|---|---|
| Web | `http://localhost:3000` |
| FastAPI and direct MCP | `http://localhost:8100` |
| PostgreSQL | `localhost:5439` |

Set `WEB_PORT`, `API_PORT` or `DB_PORT` in `.env` to override these host ports. Set `WEB_ORIGIN` to match the browser address.

## Environment and demo account

The tracked `.env.example` contains placeholders, not credentials. The default `LLM_PROVIDER=offline` needs no model key. For Groq, set `LLM_PROVIDER=groq`, choose a currently available tool-calling model ID in `LLM_MODEL`, and put the key in `LLM_API_KEY`. Keep it in the backend environment; never commit it or expose it to browser code. Local Qwen uses `LLM_PROVIDER=local` and a configured GGUF file. Do not assume a hosted model or key is available until verified with the provider.

The demo command creates `demo@twiggy.example` with password `Local-demo-1234` for local development only. Guest browsing and registration are also available. Do not use the demo credentials on a public deployment.

## MCP testing

The required tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. The `/mcp` endpoint requires `Authorization: Bearer <token>`, including for tool discovery. Use `http://localhost:3000/mcp` through the web proxy or `http://localhost:8100/mcp` directly.

For a disposable two-hour test identity, run this in PowerShell:

```powershell
Invoke-RestMethod -Method Post `
  -Uri http://localhost:3000/api/eval/token `
  -ContentType 'application/json' `
  -Body '{"diet":"veg","city":"Bengaluru","allergens":["peanuts"],"budget":500}'
```

Use the returned token as the bearer credential in your MCP client. Treat it as a secret. This evaluation endpoint is not customer authentication. Tool schemas and an Inspector example are in [docs/API.md](docs/API.md).

## Dataset and evaluation

The catalog contains **120 restaurants across six cities** and **3,000 dishes**. The official evaluation set contains **40 intents**. The recorded local Qwen replay passed **35/40 intents** with **zero detected guardrail violations**. Five intents did not pass; these figures are from local Qwen evaluation, not a hosted Groq run. See [evals/report.md](evals/report.md) for results by intent.

## Security and limitations

Passwords are Argon2id-hashed, and JWT sessions are revocable and user-scoped. MCP calls use the caller’s token and scope. The API validates catalog prices, cart ownership, dietary and listed-allergen restrictions, budgets and confirmation state. Checkout approval is bound to the user, quote and cart revision; expired or stale previews cannot place an order. High-value orders require an additional acknowledgment.

Payments and delivery tracking are simulated: the app does not charge cards, send restaurant orders or connect to a courier. Location sharing is optional. Dataset allergen labels cannot account for kitchen cross-contact and are not a clinical safety guarantee. Natural-language parsing has a bounded vocabulary and may ask for clarification.

## Further reading

- [Architecture and security](ARCHITECTURE.md)
- [HTTP and MCP API](docs/API.md)
- [Deployment](docs/DEPLOY.md)
- [Evaluation report](evals/report.md)
- [AI usage disclosure](AI_USAGE.md)
