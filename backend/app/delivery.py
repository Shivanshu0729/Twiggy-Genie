"""Short-lived, write-only rider capabilities. Only the customer can read a fix."""

import asyncio
import logging
import secrets

from fastapi import APIRouter, Request
from pydantic import Field
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from .auth import current, verify
from .commerce import digest, owned, receipt
from .db import Order, Restaurant, RiderSignal, Session, User, now
from .policy import Coords, Problem, Schema, distance_km

router = APIRouter(prefix="/api")


class Access(Schema):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class Location(Access):
    lat: float = Field(ge=-90, le=90, strict=True)
    lng: float = Field(ge=-180, le=180, strict=True)
    accuracy: float = Field(ge=0, le=100000, strict=True)


def purge():
    with Session.begin() as db:
        db.execute(delete(RiderSignal).where(RiderSignal.expires <= now()))


async def cleanup():
    while True:
        try:
            await run_in_threadpool(purge)
        except SQLAlchemyError:
            logging.warning("Location cleanup failed. Retrying in one minute.")
        await asyncio.sleep(60)


def active_until(order):
    data = receipt(order)
    if data["status"] in ("CANCELLED", "DELIVERED"):
        raise Problem("CLOSED", "Location sharing has ended for this order.", 410)
    return data["arrival"]


@router.post("/orders/{key}/rider")
def invite(request: Request, key: str):
    with Session.begin() as db:
        order = owned(db, current(db, request), key, True)
        expires = min(active_until(order), now() + 600)
        token = secrets.token_urlsafe(32)
        db.merge(
            RiderSignal(
                order_id=key,
                token_hash=digest(token),
                expires=expires,
                paired=False,
                point=None,
            )
        )
        return {"token": token, "expires": expires}


@router.delete("/orders/{key}/rider")
def revoke(request: Request, key: str):
    with Session.begin() as db:
        owned(db, current(db, request), key, True)
        db.execute(delete(RiderSignal).where(RiderSignal.order_id == key))
        return {"ok": True}


def authorize(db, token, paired):
    # Lock in the same order as cancellation, then recheck the capability under lock.
    hashed = digest(token)
    key = db.scalar(
        select(RiderSignal.order_id).where(RiderSignal.token_hash == hashed)
    )
    if key:
        order = db.get(Order, key, with_for_update=True)
        signal = db.get(RiderSignal, key, with_for_update=True)
        if (
            order
            and signal
            and signal.paired == paired
            and signal.expires > now()
            and secrets.compare_digest(signal.token_hash, hashed)
        ):
            active_until(order)
            return order, signal
    raise Problem(
        "EXPIRED", "This link has expired or been used. Ask for a new link.", 410
    )


@router.post("/rider/connect")
def connect(body: Access):
    with Session.begin() as db:
        order, signal = authorize(db, body.token, False)
        token = secrets.token_urlsafe(32)
        signal.token_hash = digest(token)
        signal.paired = True
        signal.expires = min(active_until(order), now() + 7200)
        return {"token": token, "expires": signal.expires}


@router.post("/rider/location")
def publish(body: Location):
    with Session.begin() as db:
        _, signal = authorize(db, body.token, True)
        signal.point = {**body.model_dump(exclude={"token"}), "updated": now()}
        return {"updated": signal.point["updated"]}


@router.post("/rider/stop")
def stop(body: Access):
    with Session.begin() as db:
        _, signal = authorize(db, body.token, True)
        db.delete(signal)
        return {"ok": True}


def route_for(token, key):
    with Session() as db:
        login = verify(db, token)
        order = owned(db, db.get(User, login.user_id), key)
        restaurant = db.get(Restaurant, order.summary["restaurant"]["id"])
        center = list(Coords[restaurant.city])
        pickup = [restaurant.lat, restaurant.lng]
        source, rider = "off", None
        signal = db.get(RiderSignal, key)
        if signal and signal.expires > now() and not order.cancelled:
            source = "waiting" if not signal.paired else "connected"
            if signal.point:
                if signal.point["updated"] > now() - 30:
                    source, rider = "live", signal.point
                else:
                    source = "stale"
        destination = order.destination or center
        distance = None
        if rider:
            distance = round(
                1000 * distance_km(rider["lat"], rider["lng"], *destination)
            )
        return {
            "distance_m": distance,
            "pickup": center if None in pickup else pickup,
            "approximate_pickup": None in pickup,
            "destination": destination,
            "approximate": order.destination is None,
            "source": source,
            "rider": rider,
        }
