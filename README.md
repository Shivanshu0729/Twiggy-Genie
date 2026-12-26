# Twiggy Genie

Twiggy Genie is a food-ordering app where people can search a restaurant catalog or ask an assistant for a meal. Dietary and budget constraints are checked by the server, and every order requires a fresh review and explicit approval.

![Twiggy Genie ordering workspace](docs/screenshots/home.png)

[Mobile](docs/screenshots/mobile.png) · [Group meal comparison](docs/screenshots/meal-comparison.png) · [Dish shortlist](docs/screenshots/shortlist.png)

[![CI](https://github.com/Shivanshu0729/Twiggy-Genie/actions/workflows/ci.yml/badge.svg)](https://github.com/Shivanshu0729/Twiggy-Genie/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Next.js 16.5.3](https://img.shields.io/badge/Next.js-16.5.3-000000?logo=next.js&logoColor=white)
![FastAPI 0.168.4](https://img.shields.io/badge/FastAPI-0.168.4-009688?logo=fastapi&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

## What it does

- Search restaurants and dishes by city, cuisine, price, delivery estimate and dietary needs.
- Use a multi-turn chat in English or supported Hinglish, or browse and shortlist dishes directly.
- Compare group meals by price, rating or estimated delivery time before adding a plan to the cart.
- Keep dietary, allergen, budget and delivery-time constraints through cart edits and checkout.
- Review an itemized quote before placing an order; a preview expires after five minutes and can be used once.
- Track a simulated delivery, with optional browser location sharing or a local demo rider.
- Connect MCP-compatible assistants to scoped tools over Streamable HTTP.

The distinguishing part is the boundary between language understanding and commerce: the assistant can help interpret a request, but the API validates the catalog, restrictions, totals and approval before changing an order.

## Technology

| Area | Stack |
|---|---|
| Web | Next.js App Router, React, TypeScript, Tailwind CSS |
| API | FastAPI, Pydantic, SQLAlchemy, Alembic |
| Assistant tools | Official Python MCP SDK; Streamable HTTP transport |
| Data | PostgreSQL 16 and the Twiggy Genie v1 catalog |
| Models | Groq, local Qwen through llama.cpp, or deterministic offline rules |
| Checks | Pytest, Playwright, MCP contract checks and GitHub Actions |

## Architecture

```mermaid
flowchart LR
  Browser[Next.js browser app] -->|API, chat stream| API[FastAPI]
  Client[External MCP client] -->|Bearer token| MCP[/MCP endpoint/]
  API --> Agent[Assistant orchestration]
  Agent --> MCP
  API --> Commerce[Shared commerce operations]
  MCP --> Commerce
  Commerce --> Policy[Server validation and confirmation]
  Policy --> DB[(PostgreSQL)]
```

The browser and MCP tools call the same commerce operations. Prices and order state come from the server-side catalog and database, not model output.

## Run locally

Install Docker Desktop with Compose v2, clone the repository, then run from its root:

```powershell
git clone https://github.com/Shivanshu0729/Twiggy-Genie.git
cd Twiggy-Genie
py -3 backend\scripts\setup.py
docker compose up --build -d
```

The setup script creates `.env` with local database and JWT secrets if the file does not already exist. Compose runs PostgreSQL, applies migrations and seeds the catalog. Open `http://localhost:3000`. To stop the services, run `docker compose down`; this preserves the database volume.

Compose defaults are:

| Service | Default |
|---|---|
| Web | `http://localhost:3000` |
| API and direct MCP | `http://localhost:8100` |
| PostgreSQL | `localhost:5439` |

Set `WEB_PORT`, `API_PORT` or `DB_PORT` in `.env` to use other host ports. Keep `WEB_ORIGIN` aligned with the browser origin.

## Environment and model options

The checked-in `.env.example` contains safe placeholders. For the no-key setup, leave `LLM_PROVIDER=offline`; the app uses deterministic local rules. For hosted Groq inference, set `LLM_PROVIDER=groq`, select a tool-calling model supported by your account in `LLM_MODEL`, and provide `LLM_API_KEY` in the backend environment only. Never expose that key to the browser or commit it. A local Qwen GGUF model can be selected with `LLM_PROVIDER=local` and configured using `LLM_MODEL`.

To add a local demo login after Compose starts:

```powershell
docker compose exec api python -m scripts.demo
```

The local-only account is `demo@twiggy.example` with password `Local-demo-1234`. Guest browsing and registration are also available. Do not use the demo account on a public deployment.

## MCP integration

The required tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. The MCP endpoint is `/mcp`; requests, including tool discovery, require `Authorization: Bearer <token>`. From the browser origin, use `http://localhost:3000/mcp`; direct clients can use `http://localhost:8100/mcp`.

For local testing, request a disposable two-hour identity:

```sh
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","city":"Bengaluru","allergens":["peanuts"],"budget":500}'
```

Use the returned token as the bearer credential in your MCP client. `/api/eval/token` is for evaluation, not customer authentication. The [API reference](docs/API.md) describes tool schemas, additional tools and an Inspector example.

## Dataset and evaluation

The supplied dataset contains **120 restaurants across six cities**, **3,000 dishes**, and **40 official evaluation intents**. The repository keeps the official catalog files under `data/twiggy_genie_v1/`; the evaluation report records the replay results.

The recorded local Qwen run passed **35 of 40 intents** with **zero detected guardrail violations**. Five intents did not pass, so the score should not be read as complete task coverage. These are local Qwen results, not results from a hosted Groq account. See [evals/report.md](evals/report.md) for the per-intent outcomes and metrics.

## Security and limitations

Passwords are Argon2id-hashed and JWT sessions are revocable and user-scoped. MCP tools operate under the caller’s token and scope. Server-side checks enforce catalog prices, dietary and listed-allergen restrictions, budgets and cart ownership. Checkout binds a confirmation to the user, quote and cart revision; stale or expired approvals cannot place an order. High-value orders require an additional acknowledgment, and adversarial catalog descriptions are kept out of model-facing results.

Payments and delivery tracking are simulations. The app does not charge a card, send orders to restaurants or connect to a courier service. Location sharing is optional and browser-based. Dataset allergen labels cannot describe kitchen cross-contact, so they are not a guarantee of clinical safety. Natural-language parsing has a bounded vocabulary and may ask for clarification.

## Documentation

- [Architecture and security](ARCHITECTURE.md)
- [HTTP and MCP API](docs/API.md)
- [Deployment guide](docs/DEPLOY.md)
- [Evaluation report](evals/report.md)
- [AI usage disclosure](AI_USAGE.md)
