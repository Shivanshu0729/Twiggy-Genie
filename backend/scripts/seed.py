import json

from sqlalchemy.dialects.postgresql import insert

from app.db import ROOT, Dish, Restaurant, engine


def seed():
    with engine.begin() as conn:
        for model, count in [(Restaurant, 120), (Dish, 3000)]:
            path = ROOT / "data" / "twiggy_genie_v1" / (model.__tablename__ + ".json")
            rows = json.loads(path.read_text())
            if len(rows) != count or len({r["id"] for r in rows}) != count:
                raise ValueError(f"Incomplete dataset in {path}")
            stmt = insert(model)
            conn.execute(
                stmt.on_conflict_do_update(
                    index_elements=["id"],
                    set_={key: stmt.excluded[key] for key in rows[0] if key != "id"},
                ),
                rows,
            )
            print(model.__tablename__, len(rows))


if __name__ == "__main__":
    seed()
