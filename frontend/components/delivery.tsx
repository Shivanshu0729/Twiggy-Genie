import dynamic from "next/dynamic";
import { useState } from "react";
import { Copy, ExternalLink, Radio, MapPinned, Moped } from "lucide-react";
import { api, time, type DeliveryRoute, type Order } from "@/lib/types";

const StreetMap = dynamic(() => import("./street-map"), {
  ssr: false,
  loading: () => <div className="street-map" />,
});
const label = {
  off: "Demo rider",
  waiting: "Waiting for rider",
  connected: "Waiting for GPS",
  live: "Live GPS",
  stale: "Signal paused",
};

export function Delivery({
  order,
  route,
  change,
}: {
  order: Order;
  route: DeliveryRoute;
  change: (route: DeliveryRoute) => void;
}) {
  const [invite, setInvite] = useState<{ url: string; expires: number }>();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const { rider, source } = route;
  const demo = source === "off";
  const path = "orders/" + order.order_id + "/rider";
  async function pair(remove: boolean) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      if (remove) {
        await api(path, undefined, "DELETE");
        setInvite(undefined);
      } else {
        const { token, expires } = await api<{
          token: string;
          expires: number;
        }>(path, {});
        setInvite({ url: location.origin + "/rider#" + token, expires });
      }
      change({ ...route, source: remove ? "off" : "waiting", rider: null });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="delivery">
      <div className="between flex-wrap gap-2">
        <strong className={rider ? "gps live" : demo ? "gps demo" : "gps"}>
          {rider ? (
            <Radio size={17} />
          ) : demo ? (
            <Moped size={20} />
          ) : (
            <MapPinned size={17} />
          )}
          {label[source]}
        </strong>
        <div className="flex gap-3">
          {(source === "off" || (source === "waiting" && !invite)) && (
            <button
              className="link"
              disabled={busy}
              onClick={() => pair(false)}
            >
              {source === "off" ? "Switch to live GPS" : "New link"}
            </button>
          )}
          {source !== "off" && (
            <button className="link" disabled={busy} onClick={() => pair(true)}>
              {source === "waiting" ? "Revoke link" : "Disconnect rider"}
            </button>
          )}
        </div>
      </div>
      {source === "waiting" && invite && (
        <div className="invite-rider">
          <p>
            Send this one-use link to the rider privately. Open it before{" "}
            {time(invite.expires)} and choose Start sharing on their device.
          </p>
          <input
            aria-label="Rider link"
            value={invite.url}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <div className="between gap-3 flex-wrap">
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite.url);
                  setCopied(true);
                  setError("");
                } catch {
                  setError("Select the rider link and copy it manually.");
                }
              }}
            >
              <Copy size={15} />
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              className="link"
              target="_blank"
              rel="noopener noreferrer"
              href={invite.url}
            >
              Open rider page <ExternalLink size={15} />
            </a>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {rider ? (
        <p className="sub" data-testid="gps-fix">
          {route.distance_m !== null && (
            <strong>
              {route.distance_m >= 1000
                ? (route.distance_m / 1000).toFixed(1) + " km"
                : route.distance_m + " m"}{" "}
              to {route.approximate ? "city centre" : "delivery pin"} ·{" "}
            </strong>
          )}
          {new Date(rider.updated * 1000).toLocaleTimeString("en-IN")} · ±
          {Math.ceil(rider.accuracy)} m
        </p>
      ) : (
        !demo && (
          <p className="sub">
            {source === "stale"
              ? "No fresh location. The rider marker is hidden until updates resume."
              : "The rider must allow location and keep the sharing page open."}
          </p>
        )
      )}
      <StreetMap
        key={demo ? "demo" : "gps"}
        route={route}
        orderId={order.order_id}
      />
      <div className="map-key">
        <span>
          <i>A</i>
          {order.restaurant?.name}
          {route.approximate_pickup ? " (approx.)" : ""}
        </span>
        <span>
          <i>B</i>
          {route.approximate
            ? order.restaurant?.city + " city centre (estimate)"
            : "Delivery pin"}
        </span>
        {rider && (
          <span>
            <i />
            Rider
          </span>
        )}
      </div>
      <small className="sub">
        {demo
          ? "This simulated ride runs faster than the order timeline."
          : "Straight-line guide · Order stages and ETA are simulated."}
        {route.approximate
          ? " Set a pin in Preferences for future orders."
          : ""}
      </small>
    </section>
  );
}
