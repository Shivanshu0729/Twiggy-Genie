FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /opt/twiggy/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=10001:10001 backend/ ./
COPY --chown=10001:10001 data/twiggy_genie_v1/ ../data/twiggy_genie_v1/
USER 10001
EXPOSE 8100
CMD ["sh","-c","alembic upgrade head && python -m scripts.seed && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-${API_PORT:-8100}}"]
