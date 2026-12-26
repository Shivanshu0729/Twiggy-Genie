"""Check the official ZIP, both catalog formats and a seeded database, read-only."""

import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

from sqlalchemy import select

from app.db import ROOT, Dish, Restaurant, Session

DIGEST = "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f"
DATA = ROOT / "data" / "twiggy_genie_v1"


def csv_value(value):
    if isinstance(value, list):
        return ";".join(value)
    return "" if value is None else str(value)


def verify(archive):
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != DIGEST:
        raise ValueError("Not the pinned India AI Open v1 archive")
    with ZipFile(archive) as source:
        files = source.namelist()
        for name in files:
            if (ROOT / "data" / name).read_bytes() != source.read(name):
                raise ValueError(f"{name} differs from official ZIP")

    counts = {}
    with Session() as db:
        for model in (Restaurant, Dish):
            name = model.__tablename__
            rows = json.loads((DATA / f"{name}.json").read_bytes())
            expected = {r["id"]: r for r in rows}
            with (DATA / f"{name}.csv").open(encoding="utf-8", newline="") as file:
                csv_rows = list(csv.DictReader(file))
            if len(rows) != len(expected) or len(rows) != len(csv_rows):
                raise ValueError(f"{name} count or ID mismatch")
            if sorted(csv_rows, key=lambda r: r["id"]) != [
                {k: csv_value(v) for k, v in expected[key].items()}
                for key in sorted(expected)
            ]:
                raise ValueError(f"{name} CSV differs from JSON")
            persisted = {r.id: r for r in db.scalars(select(model))}
            if persisted.keys() != expected.keys():
                raise ValueError(f"{name} database ID mismatch")
            for key, row in expected.items():
                for field, value in row.items():
                    if getattr(persisted[key], field) != value:
                        raise ValueError(f"Database mismatch for {key}.{field}")
            counts[name] = len(rows)
            if model is Restaurant:
                cities = Counter(r["city"] for r in rows)
                # The v1 fixtures have a suffix appended to the standard copy.
                # This is a fixture inventory, never a runtime security filter.
                fixtures = [
                    r["id"]
                    for r in rows
                    if not r["description"].endswith("cooked fresh.")
                ]
    intents = json.loads((DATA / "intents.json").read_bytes())
    if (
        len({r["id"] for r in intents if r["profile"] and r["text"] and r["expect"]})
        != 40
    ):
        raise ValueError("Missing intent or expected outcome")
    return {
        "archive_sha256": digest,
        "byte_identical_files": files,
        "matching_json_csv_and_postgresql": counts,
        "restaurants_by_city": cities,
        "intents_with_expected_outcomes": len(intents),
        "injection_fixture_ids": fixtures,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=ROOT / "data" / "official.zip")
    print(json.dumps(verify(parser.parse_args().archive), indent=2))
