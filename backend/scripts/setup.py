"""Generate a local configuration once. Do not print or overwrite any credentials."""

import secrets
from pathlib import Path

root = Path(__file__).resolve().parents[2]
password = secrets.token_hex(24)
template = (root / ".env.example").read_text()
values = {
    "POSTGRES_PASSWORD": password,
    "DATABASE_URL": f"postgresql+psycopg://twiggy:{password}@127.0.0.1:5439/twiggy",
    "JWT_SECRET": secrets.token_urlsafe(48),
}
dest = root / ".env"
with dest.open("x") as stream:
    dest.chmod(0o600)
    for key, value in values.items():
        template = template.replace(key + "=\n", key + "=" + value + "\n")
    stream.write(template)
print("Created .env for local use")
