"""Create an opt-in local test login. Never expose a shared account on the public deployment."""

from sqlalchemy import select

from app.auth import hasher
from app.db import Session, User, config
from app.policy import Profile

if config.app_env != "development":
    raise SystemExit("Demo login is local only")
with Session.begin() as db:
    address = "demo@twiggy.example"
    if not db.scalar(select(User).where(User.email == address)):
        db.add(
            User(
                email=address,
                password_hash=hasher.hash("Local-demo-1234"),
                profile=Profile(
                    name="Aarav",
                    diet="veg",
                    city="Bengaluru",
                    address="Church Street",
                    budget=1200,
                ).model_dump(),
            )
        )
