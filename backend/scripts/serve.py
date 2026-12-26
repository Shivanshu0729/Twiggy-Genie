"""Start both built services in the foreground. The database must already be running."""

import os
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
web_port = int(os.environ.get("PORT", "3000"))
if not 1 <= web_port <= 65535 or web_port == 8100:
    raise ValueError(
        "PORT must be a valid port distinct from the internal API port 8100"
    )
commands = [
    (
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8100",
        ],
        "backend",
    ),
    (
        [
            "node",
            "node_modules/next/dist/bin/next",
            "start",
            "--hostname",
            "0.0.0.0",
            "--port",
            str(web_port),
        ],
        "frontend",
    ),
]


def stop(sig, frame):
    raise SystemExit(0)


def main():
    procs = []
    signal.signal(signal.SIGTERM, stop)
    try:
        for cmd, subdir in commands:
            # Only the private API process needs database and model credentials.
            env = dict(os.environ)
            if subdir == "frontend":
                env = {
                    k: env[k]
                    for k in ("PATH", "HOME", "LANG", "TZ", "NODE_EXTRA_CA_CERTS")
                    if k in env
                }
                env["NEXT_TELEMETRY_DISABLED"] = "1"
            procs.append(
                subprocess.Popen(
                    cmd,
                    cwd=ROOT / subdir,
                    env=env,
                )
            )
        while all(p.poll() is None for p in procs):
            time.sleep(1)
        raise SystemExit("A service stopped.")
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            p.wait(timeout=15)


if __name__ == "__main__":
    main()
