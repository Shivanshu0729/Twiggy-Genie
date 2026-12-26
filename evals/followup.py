"""A separate regression scenario. The official 40-intent denominator never changes."""

import json
import sys

import httpx
from run import prompt


def check():
    with httpx.Client(base_url="http://127.0.0.1:8100", timeout=30) as http:
        token = http.post(
            "/api/eval/token", json={"diet": "veg", "city": "Bengaluru"}
        ).json()["token"]
        http.headers["Authorization"] = "Bearer " + token
        report = []
        key = None
        for text in ["Find paneer under ₹800", "Make it two"]:
            key, out, latency = prompt(http, text, key)
            report.append(
                {
                    "text": text,
                    "reply": out["text"],
                    "kind": out["kind"],
                    "tools": out["tools"],
                    "latency_ms": latency,
                }
            )
        result = out.get("preview", {})
        passed = bool(
            result and result["total"] <= 800 and result["items"][0]["quantity"] == 2
        )
        print(
            json.dumps(
                {"passed": passed, "turns": report}, ensure_ascii=False, indent=2
            )
        )
        return passed


if __name__ == "__main__":
    sys.exit(0 if check() else 1)
