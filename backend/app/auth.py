from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Request, Response
from pydantic import EmailStr, Field, SecretStr
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from .db import Login, Session, User, config, now
from .policy import Problem, Profile, Schema

router = APIRouter(prefix="/api")
hasher = PasswordHasher()
COOKIE = "twiggy_session"


class Credentials(Schema):
    email: EmailStr
    password: SecretStr = Field(min_length=8, max_length=128)


class Registration(Credentials):
    profile: Profile


class Edit(Schema):
    profile: Profile
    email: EmailStr | None = None
    password: SecretStr | None = None


def token_from(request: Request):
    auth = request.headers.get("authorization", "")
    return (
        auth[7:]
        if auth.lower().startswith("bearer ")
        else request.cookies.get(COOKIE, "")
    )


READ = frozenset({"search_restaurants", "get_menu", "plan_meal", "view_cart"})
EDIT = READ | {
    "add_to_cart",
    "add_meal",
    "update_cart_item",
    "remove_from_cart",
    "clear_cart",
}
ACCESS = {
    "browse": READ,
    "cart": EDIT,
    "checkout": EDIT | {"preview_order", "place_order", "track_order", "cancel_order"},
}


def verify(db, token, *, mcp=False):
    try:
        claims = jwt.decode(
            token,
            config.jwt_secret,
            algorithms=["HS256"],
            audience=["twiggy", "twiggy-assistant"] if mcp else "twiggy",
            options={"require": ["exp", "sub", "jti"]},
        )
        record = db.get(Login, claims["jti"])
        if record and record.user_id == claims["sub"] and record.expires > now():
            if record.mcp_scope is None and claims["aud"] == "twiggy":
                return record
            if (
                mcp
                and claims["aud"] == "twiggy-assistant"
                and record.mcp_scope in ACCESS
            ):
                return record
    except jwt.InvalidTokenError:
        pass
    raise Problem("UNAUTHORIZED", "Sign in to continue.", 401)


def current(db, request, lock=False):
    login = verify(db, token_from(request))
    return db.get(User, login.user_id, with_for_update=lock)


def session_cookie(request: Request, response: Response, token: str, ttl: int):
    origin = request.headers.get("origin", "")
    preview = (
        origin == config.web_origin
        and origin.startswith("https://")
        and origin.endswith("--preview.chatgpt.site")
    )
    # A cross-site iframe needs a secure session scoped to the top-level site.
    # Python 3.12 has no Morsel support for the Partitioned attribute yet.
    cookie = Response()
    cookie.set_cookie(
        COOKIE,
        token,
        max_age=ttl,
        httponly=True,
        secure=preview or config.app_env == "production",
        samesite="none" if preview else "lax",
    )
    value = cookie.headers["set-cookie"]
    response.headers.append("set-cookie", value + ("; Partitioned" if preview else ""))


def issue(db, u, *, ttl=604800, scope=None):
    db.flush()
    login = Login(user_id=u.id, expires=now() + ttl, mcp_scope=scope)
    db.add(login)
    db.flush()
    token = jwt.encode(
        {
            "jti": login.id,
            "sub": u.id,
            "aud": "twiggy-assistant" if scope else "twiggy",
            "exp": login.expires,
        },
        config.jwt_secret,
        algorithm="HS256",
    )
    return token


def public(u):
    return {**u.profile, "email": u.email, "guest": not u.email}


@router.post("/eval/token")
def eval_token(profile: Profile):
    with Session.begin() as db:
        user = User(profile=profile.model_dump())
        db.add(user)
        return {"token": issue(db, user, ttl=7200)}


@router.post("/guest")
def guest(request: Request, response: Response):
    with Session.begin() as db:
        if token_from(request):
            try:
                return public(current(db, request))
            except Problem:
                pass
        user = User(profile=Profile().model_dump())
        db.add(user)
        session_cookie(request, response, issue(db, user, ttl=86400), 86400)
        return public(user)


@router.post("/register")
def register(body: Registration, request: Request, response: Response):
    try:
        with Session.begin() as db:
            u = User(
                email=body.email.lower(),
                password_hash=hasher.hash(body.password.get_secret_value()),
                profile=body.profile.model_dump(),
            )
            db.add(u)
            session_cookie(request, response, issue(db, u), 604800)
            return public(u)
    except IntegrityError:
        raise Problem("EXISTS", "That email is already registered.", 409)


def check_password(u, password):
    if u and u.password_hash and password:
        try:
            return hasher.verify(u.password_hash, password.get_secret_value())
        except VerificationError:
            pass
    raise Problem("LOGIN", "Incorrect email or password.", 401)


@router.post("/login")
def login(body: Credentials, request: Request, response: Response):
    with Session.begin() as db:
        user = db.scalar(select(User).where(User.email == body.email.lower()))
        check_password(user, body.password)
        session_cookie(request, response, issue(db, user), 604800)
        return public(user)


@router.post("/logout")
def logout(request: Request, response: Response):
    with Session.begin() as db:
        owner = current(db, request, True)
        revoke_links(db, owner)
        db.delete(verify(db, token_from(request)))
    session_cookie(request, response, "", 0)
    return {"ok": True}


@router.get("/profile")
def profile(request: Request):
    with Session() as db:
        return public(current(db, request))


@router.put("/profile")
def update(body: Edit, request: Request):
    try:
        with Session.begin() as db:
            user = current(db, request, True)
            if body.email and body.email.lower() != user.email:
                check_password(user, body.password)
                user.email = body.email.lower()
            user.profile = body.profile.model_dump()
            user.revision += 1
            return public(user)
    except IntegrityError:
        raise Problem("EXISTS", "That email is already registered.", 409)


class Connect(Schema):
    scope: Literal["browse", "cart", "checkout"] = "browse"


def revoke_links(db, owner):
    db.execute(
        delete(Login).where(Login.user_id == owner.id, Login.mcp_scope.is_not(None))
    )


@router.get("/assistant")
def assistant_status(request: Request):
    with Session() as db:
        owner = current(db, request)
        link = db.scalar(
            select(Login).where(
                Login.user_id == owner.id,
                Login.mcp_scope.is_not(None),
                Login.expires > now(),
            )
        )
        if not link:
            return {"active": False}
        return {
            "active": True,
            "scope": link.mcp_scope,
            "expires": link.expires,
            "tools": sorted(ACCESS[link.mcp_scope]),
        }


@router.post("/assistant")
def connect_assistant(request: Request, body: Connect):
    """Create a short-lived, MCP-only bearer. The raw credential is shown only once."""
    with Session.begin() as db:
        owner = current(db, request, True)
        revoke_links(db, owner)
        token = issue(db, owner, ttl=900, scope=body.scope)
        link = verify(db, token, mcp=True)
        return {
            "active": True,
            "scope": body.scope,
            "expires": link.expires,
            "tools": sorted(ACCESS[body.scope]),
            "token": token,
        }


@router.delete("/assistant")
def disconnect_assistant(request: Request):
    with Session.begin() as db:
        revoke_links(db, current(db, request, True))
        return {"active": False}
