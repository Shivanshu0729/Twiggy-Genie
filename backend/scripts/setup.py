"""Generate a local configuration once. Do not print or overwrite any credentials."""

import os
import secrets
from pathlib import Path

root = Path(__file__).resolve().parents[2]
password = secrets.token_hex(24)
db_port = int(os.environ.get("DB_PORT", "5439"))
api_port = int(os.environ.get("API_PORT", "8100"))
web_port = int(os.environ.get("WEB_PORT", "3000"))
if any(not 1 <= port <= 65535 for port in (db_port, api_port, web_port)):
    raise ValueError("DB_PORT, API_PORT, and WEB_PORT must be valid TCP ports")
if len({db_port, api_port, web_port}) != 3:
    raise ValueError("DB_PORT, API_PORT, and WEB_PORT must be distinct")
template = (root / ".env.example").read_text()
values = {
    "POSTGRES_PASSWORD": password,
    "DATABASE_URL": f"postgresql+psycopg://twiggy:{password}@127.0.0.1:{db_port}/twiggy",
    "JWT_SECRET": secrets.token_urlsafe(48),
    "DB_PORT": str(db_port),
    "API_PORT": str(api_port),
    "WEB_ORIGIN": f"http://localhost:{web_port}",
    "WEB_PORT": str(web_port),
}
lines = []
for line in template.splitlines():
    key = line.partition("=")[0]
    lines.append(f"{key}={values[key]}" if key in values else line)
dest = root / ".env"
with dest.open("x") as stream:
    dest.chmod(0o600)
    stream.write("\n".join(lines) + "\n")
print("Created .env for local use")
