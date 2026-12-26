# Deployment

There is no verified public deployment yet. Twiggy Genie needs a Next.js frontend, a reachable FastAPI service, and persistent PostgreSQL. Deploy the database and API before the frontend.

## Netlify frontend with a separate FastAPI backend

The checked-in [`netlify.toml`](../netlify.toml) uses the `frontend` directory as the Netlify base. Netlify's Next.js adapter supports the App Router and server-side rewrites. The frontend contains no database or model secrets.

1. Provision PostgreSQL with TLS and backups. Use a dedicated database role that can run Alembic migrations.
2. Deploy `backend/Dockerfile` as a Docker web service on a host such as Render. Use the repository root as the build context and `./backend/Dockerfile` as the Dockerfile path. The image applies migrations and seeds the official catalog at startup. Keep the API reachable over HTTPS.
3. Set backend environment variables in the backend host's private settings:

   | Variable | Value |
   |---|---|
   | `APP_ENV` | `production` |
   | `DATABASE_URL` | TLS-enabled PostgreSQL URL |
   | `JWT_SECRET` | A private random value of at least 32 characters; keep it stable across releases |
   | `WEB_ORIGIN` | Exact deployed Netlify origin, with scheme and no trailing slash |
   | `MCP_URL` | Public backend HTTPS URL ending in `/mcp`, unless the backend is co-located with the MCP service |
   | `LLM_PROVIDER` | `groq`, `gemini`, `openrouter`, `local`, or `offline` |
   | `LLM_MODEL` | A tool-capable model ID for hosted inference, or a repository-relative GGUF path for local inference |
   | `LLM_API_KEY` | Private server-side provider key; leave empty for `offline` or `local` |

   Hosted providers require a live provider account and quota. Choose the model from the provider's currently supported tool-calling models. The source includes Groq support, but live hosted inference has not been verified.
4. Import the repository into Netlify. Keep the `netlify.toml` build configuration and set `API_ORIGIN` in Netlify's **build environment variables** to the backend HTTPS origin without a trailing slash. Do not put `DATABASE_URL`, `JWT_SECRET`, `POSTGRES_PASSWORD`, or `LLM_API_KEY` in Netlify.
5. Set the backend's `WEB_ORIGIN` to the exact production Netlify URL, redeploy the backend, then build and deploy the frontend. Netlify's Next build fails intentionally if `API_ORIGIN` is missing or not HTTPS.
6. Verify `GET /health` at both the direct backend origin and the Netlify origin. Then test guest browsing, registration, chat streaming, MCP discovery, a fresh preview, simulated checkout, order status and cancellation.

The API's public `/mcp` route requires bearer authentication, including for tool discovery. Do not put an account token in source, screenshots, deployment logs or issue reports.

## Single-origin Docker deployment

The root [`Dockerfile`](../Dockerfile) builds both Next.js and FastAPI into one service. [`render.yaml`](../render.yaml) describes this option. It needs an external PostgreSQL database. Configure `DATABASE_URL`, a stable `JWT_SECRET`, the provider settings, and an HTTPS `WEB_ORIGIN` if using a custom domain. Render supplies the service URL when no custom origin is set. The API listens privately on port 8100 and the frontend on the service's assigned port.

Do not deploy both the single-origin container and the separate Netlify frontend to the same domain. Pick one layout. Review service availability, costs, memory and database limits in the host dashboard before provisioning; no paid services are created by this repository.

## Local Docker Compose

From the repository root:

```powershell
py -3 backend\scripts\setup.py
docker compose up --build -d
docker compose logs -f api web
```

On macOS or Linux, use `python3 backend/scripts/setup.py`. The setup script creates `.env` only if it does not exist. It generates local database and JWT secrets and defaults to `LLM_PROVIDER=offline`. Compose defaults to web `3000`, API `8100`, and PostgreSQL `5439`. Override `WEB_PORT`, `API_PORT`, or `DB_PORT` in `.env` when those host ports are occupied. The frontend proxy points to the API service on the configured container API port.

The Compose API runs migrations and seeds the official dataset on startup. Check `http://localhost:3000/health` for readiness. `docker compose down` stops the services and preserves the named database volume. Do not remove volumes unless you intend to delete local application data.

## Separate local development processes

Start the database with `docker compose up -d db`, activate a Python 3.12 environment, and install `backend/requirements.txt`. From `backend`, run:

```sh
alembic upgrade head
python -m scripts.seed
uvicorn app.main:app --reload --port 8100
```

In another terminal, from `frontend`:

```sh
npm ci
npm run dev
```

The Next.js development proxy defaults to `http://127.0.0.1:8100`; set `API_PORT` or `API_ORIGIN` to use a different backend. Set `WEB_PORT` for Playwright's default base URL. Keep `WEB_ORIGIN` aligned with the browser origin.

## Secret handling and rollback

`.env` is ignored by Git. Keep local secrets in that file and deployment secrets in the backend host's secret manager. Never commit `.env`, paste a provider key into chat, or place a backend key in a `NEXT_PUBLIC_*` variable. Rotate any key that has been shared or exposed. The model key is optional for offline and local model modes.

Database migrations run at startup in the provided Docker images; start with one API instance to avoid concurrent migration runs. Back up PostgreSQL before upgrades. Roll back by redeploying the previous image only when its schema remains compatible; use a forward migration for schema changes.
