"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Navigation, Radio, ShieldCheck, Soup } from "lucide-react";
import { Button } from "@/components/ui/button";
import { locate } from "@/lib/position";
import { api, ServiceError, time } from "@/lib/types";

type Session = { token: string; expires: number };
function release(token: string) {
  void fetch("/api/rider/stop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    keepalive: true,
  }).catch(() => {});
}

export default function RiderPage() {
  const [phase, setPhase] = useState<
    "idle" | "starting" | "sharing" | "stopped"
  >("idle");
  const [note, setNote] = useState("");
  const session = useRef<Session | null>(null);
  const run = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const endSession = useCallback(() => {
    run.current++;
    window.clearTimeout(timer.current);
    if (session.current) release(session.current.token);
    session.current = null;
  }, []);
  const stop = useCallback(
    (note: string) => {
      endSession();
      setNote(note);
      setPhase("stopped");
    },
    [endSession],
  );
  useEffect(() => {
    function close() {
      stop("Sharing stopped. Request a new link to reconnect.");
    }
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      endSession();
    };
  }, [endSession, stop]);

  async function start() {
    const invite = location.hash.slice(1);
    if (!/^[\w-]{43}$/.test(invite))
      return stop("Ask the customer for a new one-time link.");
    setPhase("starting");
    setNote("Waiting for a location fix…");
    const id = ++run.current;
    async function report() {
      if (run.current !== id) return;
      if (session.current && session.current.expires <= Date.now() / 1000)
        return stop("This delivery has ended.");
      if (document.hidden) {
        setNote("Location paused. Keep this page open to share.");
        timer.current = window.setTimeout(report, 2000);
        return;
      }
      try {
        const { latitude, longitude, accuracy } = await locate();
        if (run.current !== id) return;
        if (!session.current) {
          const result = await api<Session>("rider/connect", { token: invite });
          if (run.current !== id) return release(result.token);
          session.current = result;
          history.replaceState(null, "", location.pathname);
          setPhase("sharing");
        }
        if (!document.hidden) {
          const r = await api<{ updated: number }>("rider/location", {
            token: session.current.token,
            lat: latitude,
            lng: longitude,
            accuracy,
          });
          if (run.current !== id) return;
          setNote(
            "Last shared at " +
              time(r.updated) +
              " · Accurate to " +
              Math.ceil(accuracy) +
              " m",
          );
        }
      } catch (e) {
        if (run.current !== id) return;
        const message = (e as Error).message;
        if (e instanceof ServiceError && e.code === "EXPIRED")
          return stop(message);
        if (!session.current) {
          setPhase("idle");
          setNote(message);
          return;
        }
        if (message.startsWith("Location is blocked")) return stop(message);
        setNote(message + " Retrying…");
      }
      timer.current = window.setTimeout(report, 6000);
    }
    await report();
  }
  const active = phase === "sharing" || phase === "starting";
  return (
    <main className="rider-page">
      <section>
        <div className="speaker">
          <Soup size={23} /> Twiggy Genie
        </div>
        <span className="locator">
          {active ? <Radio size={34} /> : <Navigation size={34} />}
        </span>
        <h1>
          {phase === "sharing"
            ? "Location sharing on"
            : phase === "stopped"
              ? "Sharing ended"
              : "Share rider location"}
        </h1>
        <p>
          {active
            ? "Keep this tab visible and your screen on. Location updates pause in the background."
            : "Only start if you know the customer who sent this link. Your device will share its real location with them for this demo order."}
        </p>
        <p className="sub">
          <ShieldCheck size={17} />
          Only your latest fix is kept. Sharing ends when you stop, close this
          page, at delivery, or after two hours at most.
        </p>
        {note && <strong role="status">{note}</strong>}
        {active ? (
          <Button
            variant="outline"
            onClick={() => stop("Location updates stopped on this device.")}
          >
            Stop sharing
          </Button>
        ) : phase === "idle" ? (
          <Button onClick={start}>Start sharing</Button>
        ) : null}
      </section>
    </main>
  );
}
