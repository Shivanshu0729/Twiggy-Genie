# Public deployment checklist

The local preview is private. The judging service needs an unauthenticated public website and public HTTPS access to the token endpoint. MCP itself must still require the bearer header. Use hosting with a persistent database and an always-on API through **31 January 2027**. Confirm the account's plan and cost before provisioning.

## 1. Keep the original repository history

If starting from the Git bundle instead of this workspace, run `git clone Twiggy-Genie.bundle Twiggy-Genie`. The ZIP is a working-tree snapshot without Git metadata. Review the dataset terms, test-only login, author identity and contents before publishing. The repository has genuine incremental commits from the build session. The updated competition checklist requires a public repository created after the brief unlocked on 21 December.

Create an empty public repository named Twiggy-Genie in the intended GitHub account, without a generated README. With an authenticated Git client in the project folder, run the following after replacing YOUR_ACCOUNT.

```sh
git status
git log --oneline
git remote add origin https://github.com/YOUR_ACCOUNT/Twiggy-Genie.git
git push -u origin main
```

Confirm the GitHub Actions job and test artifacts. Resolve any failures before submitting.

## 2. Create hosted PostgreSQL

Create a Neon or Supabase Postgres project in a region near the API. Save the database connection URI in the backend host's secrets. The native form is `postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require`. URL-encode credentials. Prefer the direct or session endpoint for migrations. Use a dedicated database and a role permitted to create the schema. Keep local demo credentials out of this database. Enable backups.

## 3. Choose one deployment layout

### One public URL on Render

Use this layout if you want the website, API, chat stream and external MCP client to share one origin. The root Dockerfile builds Next, runs migrations and seeding, starts FastAPI privately, and serves Next on the hosting port. PostgreSQL remains external.

1. In Render select **New → Blueprint**, connect the public repository, select main and review [render.yaml](../render.yaml). The blueprint specifies a free web service and manual deployments. Render may require an account or payment method. Review the displayed price and capacity before accepting. A sleeping instance can miss a judge’s timeout. Use an always-on plan if you can authorize it or choose an existing always-on server with enough memory.
2. In the secret fields set DATABASE_URL to the TLS connection URI from step 2, LLM_PROVIDER to gemini or openrouter, LLM_MODEL to the exact tool-capable model ID from your account, and LLM_API_KEY to its private key. Render generates JWT_SECRET. Keep the same value across releases. No API key belongs in GitHub, the browser, or chat. For a local infrastructure check, offline mode runs the parser alone. Verify a real model before presenting model integration.
3. Deploy one instance. Render supplies RENDER_EXTERNAL_URL for origin checks. Set WEB_ORIGIN yourself if using a custom HTTPS domain. On another Docker host set WEB_ORIGIN and JWT_SECRET yourself and expose PORT, default 3000. Port 8100 stays private to the container. No separate frontend build is needed.
4. Check GET /health. Expect status ok, 3000 dishes and the provider you selected. Use this same origin for all checks in step 5. Redeploy manually from the intended commit after changes.

### Separate services on Render and Vercel

#### Deploy FastAPI on Render

1. Create a Docker Web Service from main. Use the repository root as build context and `./backend/Dockerfile` for the Dockerfile. Select an always-on instance.
2. Set APP_ENV to production, PORT to 8100, DATABASE_URL to the hosted URL, JWT_SECRET to a new random secret, WEB_ORIGIN to the intended Vercel HTTPS origin, and MCP_URL to the trusted API URL ending in /mcp. Generate the secret privately using `openssl rand -hex 48`. Do not add it to Git. When both services share a process the worker can use the private loopback listener at port 8100 to avoid a public round trip. A remote MCP URL must be HTTPS and entirely under your control.
3. Choose gemini or openrouter for LLM_PROVIDER and set LLM_API_KEY and LLM_MODEL to an available tool-calling model. Verify the model ID in the provider account. The standard Docker image does not ship Qwen weights. Offline mode is useful to isolate service failures.
4. Use /health as the service health check. On startup the image applies Alembic and upserts the official catalog. Start with one instance to avoid concurrent migrations. For multiple replicas move migration and seed to a single release job.
5. Verify the health response includes 3000 dishes and the selected provider. Do not enable a site-wide login wall on the API. Keep PostgreSQL private.

#### Deploy Next.js on Vercel

Import the same repository. Set the project root to frontend and the framework to Next.js. Set API_ORIGIN to the public backend origin, including https and no trailing slash. Use a Node 24 runtime, npm ci and npm run build. Deploy the production branch. Update WEB_ORIGIN on the backend to the exact production domain if it changed. Rebuild the frontend after changing API_ORIGIN because the rewrite destinations are built into Next. Verify the deployed app has no development fallback addresses in its network requests.

## 4. Verify provider and spending limits

Confirm database storage, model quota, availability and hosting capacity through 31 January. Keep application secrets and private database strings out of screenshots. Test again after the service has been idle. Check the serving commit in the hosting dashboard.

## 5. Verify the deployed origin from a clean browser and an external client

Run **GitHub → Actions → Verify public release → Run workflow** on main. Enter your own production HTTPS origin, without a path. Enable the five-minute expiry test. The workflow issues fresh test profiles, creates and cancels simulated orders, then replays the 40 official prompts. Download the live-verification artifact. Inspect the actual successes, failure reasons and fallback count even if the workflow is green. The pass gate checks the contract, transport and measured violations. It allows reported unfulfilled requests.

For a local terminal using the installed Python dependencies, run the same checks as follows.

```sh
WEB=https://YOUR-WEB-DOMAIN
python evals/contract.py --base "$WEB" --expiry --out evals/live-contract.json
python evals/run.py --base "$WEB" --out live
```


- Open the production URL in an incognito window. Ensure guests can browse, create an account, change preferences and reach an itemized order preview. Use a simulated order for confirmation and tracking.
- At the web origin and the direct backend origin, check GET /health, POST /api/eval/token and the Inspector commands from README. Verify unauthenticated MCP access returns 401. Test tools/list, get_menu and the complete approval flow. Confirm the proxy preserves bearer headers and streams events without buffering.
- Run `python evals/run.py --base https://YOUR-WEB-DOMAIN --out hosted` against the public system and inspect fallback counts and failures. Run `APP_URL=https://YOUR-WEB-DOMAIN npm test` from frontend with a clean test database. Playwright creates test accounts and orders.
- From Connect AI grant Edit cart and run Test connection. Verify nine permitted tools, revoke access, then run `python evals/handoff.py --base https://YOUR-WEB-DOMAIN --approve-demo` using the deployed origin.
- Check provider quotas, sleeping, proxy response limits, logs and billing. The EventSource client reconnects, but the live page still needs a host that supports streaming. Use the direct API origin for MCP diagnostics if the edge imposes limits.
- Test the HTTPS rider page in a separate browser. Check location permission, foreground movement, revocation and cancellation. Avoid logging request bodies. Allow HTTPS connections to tiles.openfreemap.org for the customer map and check basemap attribution. Review map service capacity and privacy requirements before scaling.
- Review the actual public repo, live URL and [submission wording](SUBMISSION.txt) personally. Competition links lock on submission. Supply the public web URL only after the required API paths work there. Do not attest to understanding the code without reviewing it.

No public URL has been provisioned or validated in this build. Account authorization, domain selection, billing decisions, competition submission and long-term availability remain with the account holder.

## Netlify frontend deployment

The Netlify configuration deploys only the Next.js frontend. Host PostgreSQL and FastAPI separately, such as on Render or another always-on server.

1. Import the GitHub repository and leave the project root at the repository root. Netlify reads [netlify.toml](../netlify.toml).
2. Set `API_ORIGIN` in Netlify build environment variables to the public HTTPS FastAPI origin, with no trailing slash.
3. Set the backend `APP_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN` to the exact Netlify URL, `MCP_URL` to the backend `/mcp` URL, `LLM_PROVIDER=groq`, `LLM_MODEL` to an available Groq tool-calling model, and `LLM_API_KEY` to the Groq secret. Keep all backend secrets in the backend host, never in Netlify or Git.
4. Redeploy the frontend after changing `API_ORIGIN`. The Next.js rewrite destinations are created during the build.
5. Verify `https://YOUR-SITE.netlify.app/health`, the app, login, chat, MCP tools and order confirmation. Netlify must be able to reach the hosted API.

Do not put `LLM_API_KEY`, `DATABASE_URL`, `JWT_SECRET` or `POSTGRES_PASSWORD` in Netlify client variables. Deploy the FastAPI backend before the frontend.
