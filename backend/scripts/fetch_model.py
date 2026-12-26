"""Download the optional Apache-2.0 local model. Resume partial downloads and check the published digest."""

import hashlib
from pathlib import Path

import httpx

URL = "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf"
SHA256 = "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
path = Path(__file__).resolve().parents[2] / ".local" / "qwen.gguf"
path.parent.mkdir(exist_ok=True)


def valid(file):
    if not file.exists():
        return False
    with file.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == SHA256


if not valid(path):
    temp = path.with_suffix(".part")
    start = temp.stat().st_size if temp.exists() else 0
    with httpx.stream(
        "GET",
        URL,
        headers={"Range": f"bytes={start}-"},
        follow_redirects=True,
        timeout=120,
    ) as r:
        r.raise_for_status()
        with temp.open("ab" if r.status_code == 206 else "wb") as f:
            for chunk in r.iter_bytes():
                f.write(chunk)
    if not valid(temp):
        raise ValueError("Model checksum mismatch")
    temp.replace(path)
print("Verified", path)
