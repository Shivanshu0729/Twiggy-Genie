import time
import uuid
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import JSON, ForeignKey, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")
    database_url: str = Field(pattern=r"^postgresql(\+psycopg)?://")
    jwt_secret: str = Field(min_length=32)
    app_env: Literal["development", "production"] = "development"
    web_origin: str = "http://localhost:3000"
    api_port: int = Field(default=8100, ge=1, le=65535)
    mcp_url: str = ""
    llm_provider: Literal["gemini", "groq", "openrouter", "offline", "local"] = "offline"
    llm_api_key: str = ""
    llm_model: str = ""


config = Settings()
if not config.mcp_url:
    config.mcp_url = f"http://127.0.0.1:{config.api_port}/mcp"
if config.app_env == "production" and not config.web_origin.startswith("https://"):
    raise ValueError("Set WEB_ORIGIN to the HTTPS frontend origin")
if config.llm_provider == "local" and not (
    config.llm_model and (ROOT / config.llm_model).is_file()
):
    raise ValueError(
        "Local GGUF file missing. Set LLM_MODEL relative to the repository root."
    )
if config.llm_provider in ("openrouter", "gemini", "groq") and not (
    config.llm_api_key and config.llm_model
):
    raise ValueError("Set LLM_API_KEY and LLM_MODEL for hosted inference")
engine = create_engine(
    config.database_url.replace("postgresql://", "postgresql+psycopg://"),
    pool_pre_ping=True,
)
Session = sessionmaker(engine, expire_on_commit=False)


def uid():
    return uuid.uuid4().hex


def now():
    return int(time.time())


class Base(DeclarativeBase):
    pass


class Restaurant(Base):
    __tablename__ = "restaurants"
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    city: Mapped[str] = mapped_column(index=True)
    cuisine: Mapped[str]
    description: Mapped[str]
    lat: Mapped[float | None]
    lng: Mapped[float | None]
    rating: Mapped[float]
    open_hours: Mapped[str]
    is_open: Mapped[bool]
    price_band: Mapped[int]


class Dish(Base):
    __tablename__ = "dishes"
    id: Mapped[str] = mapped_column(primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str]
    veg_type: Mapped[str]
    jain_friendly: Mapped[bool]
    spice_level: Mapped[int]
    allergens: Mapped[list | None] = mapped_column(JSON)
    price: Mapped[int]
    prep_minutes: Mapped[int]
    rating: Mapped[float]


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    email: Mapped[str | None] = mapped_column(unique=True)
    password_hash: Mapped[str | None]
    profile: Mapped[dict] = mapped_column(JSON)
    cart: Mapped[dict] = mapped_column(JSON, default=dict)
    revision: Mapped[int] = mapped_column(default=0)
    memory_since: Mapped[int] = mapped_column(default=0)


class Owned:
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    created: Mapped[int] = mapped_column(default=now)


class Login(Owned, Base):
    __tablename__ = "sessions"
    mcp_scope: Mapped[str | None]
    expires: Mapped[int]


class Confirmation(Owned, Base):
    __tablename__ = "confirmations"
    digest: Mapped[str]
    expires: Mapped[int]
    used: Mapped[bool] = mapped_column(default=False)


class Order(Owned, Base):
    __tablename__ = "orders"
    summary: Mapped[dict] = mapped_column(JSON)
    address: Mapped[str]
    destination: Mapped[list | None] = mapped_column(JSON)
    cancelled: Mapped[bool] = mapped_column(default=False)


class Chat(Owned, Base):
    __tablename__ = "chats"
    title: Mapped[str]
    state: Mapped[dict] = mapped_column(JSON, default=dict)
    messages: Mapped[list] = mapped_column(JSON, default=list)
    version: Mapped[int] = mapped_column(default=0)


class Invite(Owned, Base):
    __tablename__ = "invites"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    revision: Mapped[int]
    expires: Mapped[int]


class RiderSignal(Base):
    """Exactly one current sharing capability and latest position per order."""

    __tablename__ = "rider_signals"
    order_id: Mapped[str] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), primary_key=True
    )
    token_hash: Mapped[str] = mapped_column(unique=True)
    paired: Mapped[bool] = mapped_column(default=False)
    expires: Mapped[int]
    point: Mapped[dict | None] = mapped_column(JSON)
