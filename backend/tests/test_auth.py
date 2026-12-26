from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import auth
from app.db import Session, User, uid
from app.policy import Problem

app = FastAPI()
app.include_router(auth.router)


@app.exception_handler(Problem)
async def problem(request: Request, exc):
    return JSONResponse(exc.data(), exc.status)


def test_auth():
    c = TestClient(app)
    data = {"email": uid() + "@example.com", "password": "testing registration"}
    assert (
        c.post("/api/register", json={**data, "profile": {"name": "A"}}).status_code
        == 200
    )
    with Session() as db:
        assert db.scalar(
            select(User).where(User.email == data["email"])
        ).password_hash.startswith("$argon2")
    cookie = c.cookies[auth.COOKIE]
    assert c.post("/api/logout").is_success
    assert (
        c.get("/api/profile", headers={"Authorization": "Bearer " + cookie}).status_code
        == 401
    )
    assert c.post("/api/login", json=data).is_success
    assert c.get("/api/profile").json()["name"] == "A"
    assert (
        c.post("/api/login", json={**data, "password": "badpassword"}).status_code
        == 401
    )


def test_evaluator():
    c = TestClient(app)
    tokens = [
        c.post(
            "/api/eval/token", json={"diet": "veg", "allergens": ["Peanuts"]}
        ).json()["token"]
        for _ in range(2)
    ]
    with Session() as db:
        assert len({auth.verify(db, t).user_id for t in tokens}) == 2
    assert c.post("/api/eval/token", json={"diet": "invalid"}).status_code == 422
    assert c.get(
        "/api/profile", headers={"Authorization": "Bearer " + tokens[0]}
    ).json()["allergens"] == ["peanut"]


def test_preview_cookie_scope(monkeypatch):
    preview = "https://test--3000--preview.chatgpt.site"
    monkeypatch.setattr(auth.config, "web_origin", preview)
    c = TestClient(app, base_url=preview)
    header = (
        c.post("/api/guest", headers={"Origin": preview}).headers["set-cookie"].lower()
    )
    assert all(
        v in header for v in ["httponly", "secure", "samesite=none", "partitioned"]
    )
    clear = (
        c.post("/api/logout", headers={"Origin": preview}).headers["set-cookie"].lower()
    )
    assert "max-age=0" in clear and "partitioned" in clear
    regular = (
        TestClient(app)
        .post("/api/guest", headers={"Origin": "http://localhost:3000"})
        .headers["set-cookie"]
        .lower()
    )
    assert "samesite=lax" in regular and "partitioned" not in regular
