# One public listener for hosts where a split frontend and API are inconvenient.
FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG API_PORT=8100
ENV API_PORT=$API_PORT
COPY frontend/package*.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ ./
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

FROM python:3.12-slim
WORKDIR /opt/twiggy
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 APP_ENV=production PORT=3000
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=web /usr/local/bin/node /usr/local/bin/node
RUN node --version
COPY --from=web --chown=10001:10001 /app /opt/twiggy/frontend
COPY --chown=10001:10001 backend/ backend/
COPY --chown=10001:10001 data/twiggy_genie_v1/ data/twiggy_genie_v1/
USER 10001
EXPOSE 3000
CMD ["sh","-ec","export WEB_ORIGIN=\"${WEB_ORIGIN:-${RENDER_EXTERNAL_URL:-}}\"; cd backend; alembic upgrade head; python -m scripts.seed; exec python scripts/serve.py"]
