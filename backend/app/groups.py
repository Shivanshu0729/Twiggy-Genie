"""A single-use add capability. No host data or checkout access is delegated."""

import secrets

from fastapi import APIRouter, Request
from pydantic import Field
from sqlalchemy import delete

from .auth import current
from .commerce import add_to_cart, digest, get, get_menu, summary
from .contracts import Add, DishID, Menu
from .db import Dish, Invite, Session, User, now
from .policy import Problem, Schema, guard

router = APIRouter(prefix="/api/group")


class Link(Schema):
    token: str = Field(pattern="^[A-Za-z0-9_-]{43}$")


class Contribution(Link):
    dish_id: DishID


@router.post("/invite")
def invite(request: Request):
    with Session.begin() as db:
        user = current(db, request, True)
        cart = summary(db, user)
        if not cart["items"]:
            raise Problem("EMPTY", "Add a dish first.")
        token = secrets.token_urlsafe(32)
        db.execute(delete(Invite).where(Invite.user_id == user.id))
        db.add(
            Invite(
                id=digest(token),
                user_id=user.id,
                restaurant_id=cart["restaurant"]["id"],
                revision=user.revision,
                expires=now() + 600,
            )
        )
        return {"token": token}


@router.delete("/invite")
def revoke(request: Request):
    with Session.begin() as db:
        user = current(db, request, True)
        db.execute(delete(Invite).where(Invite.user_id == user.id))
        return {"ok": True}


def resolve(db, token):
    key = digest(token)
    link = db.get(Invite, key)
    error = Problem(
        "EXPIRED",
        "This invitation has expired or the cart changed. Ask for a new link.",
        410,
    )
    if not link:
        raise error
    owner = db.get(User, link.user_id, with_for_update=True)
    link = db.get(Invite, key, populate_existing=True, with_for_update=True)
    if not link or link.expires <= now() or owner.revision != link.revision:
        raise error
    return owner, link


@router.post("/menu")
def choices(request: Request, body: Link):
    with Session.begin() as db:
        guest = current(db, request)
        owner, link = resolve(db, body.token)
        # Do not reveal the host's private restrictions, address or ETA.
        options = get_menu(db, guest, Menu(restaurant_id=link.restaurant_id))
        for dish in options["dishes"]:
            dish.pop("eta_minutes")
        return options


@router.post("/add")
def contribute(request: Request, body: Contribution):
    with Session.begin() as db:
        guest = current(db, request)
        owner, link = resolve(db, body.token)
        dish = get(db, Dish, body.dish_id, True)
        guard(dish, guest.profile)
        if guest.profile.get("budget") and dish.price > guest.profile["budget"]:
            raise Problem("BUDGET", "This portion exceeds your default budget.")
        try:
            add_to_cart(
                db,
                owner,
                Add(
                    dish_id=dish.id,
                    restaurant_id=link.restaurant_id,
                    diet=guest.profile["diet"],
                    allergens=guest.profile["allergens"],
                ),
            )
        except Problem:
            raise Problem(
                "INCOMPATIBLE",
                "This dish isn't compatible with the group cart. Try a different dish.",
            )
        db.delete(link)
        return {"added": dish.name}
