import { useEffect, useRef, useState } from "react";
import { Bike, Check, Pause, Play, RotateCcw } from "lucide-react";
import * as L from "leaflet";
import { StreetTiles } from "@/lib/map-tiles";
import { DemoRoute, measure } from "@/lib/demo-route";
import type { DeliveryRoute } from "@/lib/types";

const DURATION = 40_000;
type Clock = { elapsed: number; since: number | null; speed: number };
function elapsed(clock: Clock) {
  return Math.min(
    DURATION,
    clock.elapsed +
      (clock.since === null
        ? 0
        : Math.max(0, Date.now() - clock.since) * clock.speed),
  );
}
function readClock(key: string): Clock {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      saved &&
      [1, 2, 4].includes(saved.speed) &&
      Number.isFinite(saved.elapsed) &&
      saved.elapsed >= 0 &&
      (saved.since === null || Number.isFinite(saved.since))
    )
      return saved;
  } catch {
    /* Storage may be blocked inside embedded previews. */
  }
  return { elapsed: 0, since: Date.now(), speed: 1 };
}

export default function StreetMap({
  route,
  orderId,
}: {
  route: DeliveryRoute;
  orderId: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const scooter = useRef<HTMLDivElement>(null);
  const state = useRef<{
    map: L.Map;
    dot: L.CircleMarker;
    accuracy: L.Circle;
    ride: ReturnType<typeof measure>;
    remaining: L.Polyline;
  } | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const demo = route.source === "off";
  const key = "twiggy:ride:" + orderId;
  const [clock, setClock] = useState<Clock>(() => readClock(key));
  const [stats, setStats] = useState({ seconds: DURATION / 1000, metres: 0 });
  const {
    pickup: [lat, lng],
    destination: [endLat, endLng],
    rider,
  } = route;

  useEffect(() => {
    const element = box.current!;
    const map = L.map(element, {
      scrollWheelZoom: false,
      attributionControl: false,
      zoomControl: true,
      zoomSnap: 0.25,
    });
    L.control.attribution({ prefix: false }).addTo(map);
    const points: L.LatLngTuple[] = [
      [lat, lng],
      [endLat, endLng],
    ];
    const sketch = demo ? new DemoRoute(points[0], points[1]) : undefined;
    const tiles = new StreetTiles(sketch).addTo(map);
    tiles.on("tileerror", () => setTilesFailed(true));
    tiles.on("tileload", () => setTilesFailed(false));
    const path = sketch?.fallback() ?? points.map((p) => L.latLng(p));
    const outline = L.polyline(path, {
      color: "white",
      opacity: 0.9,
      weight: 7,
      interactive: false,
    });
    if (demo) outline.addTo(map);
    const guide = L.polyline(path, {
      color: demo ? "#9a9894" : "#b94110",
      weight: 3,
      dashArray: demo ? "3 6" : "5 7",
      interactive: false,
    }).addTo(map);
    const remaining = L.polyline(path, {
      color: "#ee5315",
      weight: 4.5,
      interactive: false,
    });
    if (demo) remaining.addTo(map);
    points.forEach((point, i) => {
      const title = i ? "Delivery" : "Pickup";
      const icon = L.divIcon({
        className: i ? "map-pin dropoff" : "map-pin",
        html: i ? "B" : "A",
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker(point, { icon, title, alt: title })
        .addTo(map)
        .bindTooltip(title);
    });
    const dot = L.circleMarker(points[0], {
      radius: 9,
      fillColor: "#1658dc",
      color: "white",
      weight: 3,
      fillOpacity: 1,
      pane: "markerPane",
    }).bindTooltip("Rider");
    const accuracy = L.circle(points[0], {
      color: "#1658dc",
      weight: 1,
      fillOpacity: 0.12,
      interactive: false,
    });
    const scene = { map, dot, accuracy, ride: measure(path), remaining };
    state.current = scene;
    // Only use the first viewport. Panning and zooming must not reroute the ride.
    const finishRoute = () => {
      if (!tiles.demo) return;
      const streetPath = tiles.demo.trace();
      tiles.demo = undefined;
      scene.ride = measure(streetPath);
      outline.setLatLngs(streetPath);
      guide.setLatLngs(streetPath);
      map.fire("ridepath");
    };
    tiles.once("load", finishRoute);
    const fallback = window.setTimeout(finishRoute, 2200);
    map.fitBounds(points, { padding: [43, 46], maxZoom: 16 });
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(element);
    return () => {
      window.clearTimeout(fallback);
      observer.disconnect();
      state.current = null;
      map.remove();
    };
  }, [lat, lng, endLat, endLng, demo]);

  useEffect(() => {
    const { map, dot, accuracy } = state.current!;
    if (!rider) {
      dot.remove();
      accuracy.remove();
      return;
    }
    const fix: L.LatLngTuple = [rider.lat, rider.lng];
    accuracy.setLatLng(fix).setRadius(rider.accuracy).addTo(map);
    dot.setLatLng(fix).addTo(map);
    if (!map.getBounds().pad(-0.08).contains(fix))
      map.fitBounds([[lat, lng], [endLat, endLng], fix], {
        padding: [40, 40],
        maxZoom: 16,
      });
  }, [rider, lat, lng, endLat, endLng, demo]);

  useEffect(() => {
    if (!demo) return;
    const scene = state.current!;
    const { map, remaining } = scene;
    const marker = scooter.current!;
    try {
      sessionStorage.setItem(key, JSON.stringify(clock));
    } catch {
      /* Playback still works without storage. */
    }
    let frame = 0,
      previous = -1;
    function paint() {
      const ms = elapsed(clock);
      const progress = ms / DURATION;
      const point = scene.ride(progress);
      // Leaflet's standard markers round to integer pixels. Keep fractional
      // coordinates for the scooter so slow movement remains visible.
      const pixel = map
        .project(point.position)
        .subtract(map.getPixelOrigin())
        .add(map.layerPointToContainerPoint(L.point(0, 0)));
      marker.style.transform =
        "translate3d(" +
        pixel.x +
        "px," +
        pixel.y +
        "px,0) translate(-50%,-50%)";
      marker.dataset.west = String(point.west);
      remaining.setLatLngs(point.trail);
      const seconds = Math.ceil((DURATION - ms) / 1000);
      if (previous !== seconds) {
        previous = seconds;
        setStats({ seconds, metres: point.remaining });
      }
      return ms < DURATION;
    }
    function tick() {
      if (paint() && clock.since !== null) frame = requestAnimationFrame(tick);
    }
    function refresh() {
      previous = -1;
      paint();
    }
    map.on("move zoom viewreset resize ridepath", refresh);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      map.off("move zoom viewreset resize ridepath", refresh);
    };
  }, [clock, demo, key, lat, lng, endLat, endLng]);

  const percent = Math.round((1 - (stats.seconds * 1000) / DURATION) * 100);
  const done = stats.seconds === 0;
  const paused = clock.since === null;
  return (
    <>
      <div className="map-frame">
        <div
          ref={box}
          className="street-map"
          role="region"
          aria-label="Delivery map"
        />
        {demo && (
          <div
            ref={scooter}
            data-testid="demo-rider"
            className={"demo-rider" + (done ? " arrived" : "")}
            role="img"
            aria-label={
              done ? "Demo rider at destination" : "Simulated delivery rider"
            }
          >
            {done ? (
              <Check size={21} strokeWidth={3} />
            ) : (
              <Bike size={25} strokeWidth={2.1} />
            )}
          </div>
        )}
        {tilesFailed && (
          <small>Street tiles unavailable · Relative positions only</small>
        )}
      </div>
      {demo && (
        <div className="ride-controls">
          <div
            className="ride-progress"
            role="progressbar"
            aria-label="Demo trip progress"
            aria-valuenow={percent}
          >
            <span style={{ width: percent + "%" }} />
          </div>
          <span className="ride-readout" data-testid="demo-distance">
            {done ? (
              "Demo complete"
            ) : (
              <>
                <b>
                  {stats.metres >= 1000
                    ? (stats.metres / 1000).toFixed(1) + " km"
                    : stats.metres + " m"}{" "}
                  left
                </b>
                <span>
                  {" "}
                  ·{" "}
                  {paused
                    ? "Paused"
                    : Math.ceil(stats.seconds / clock.speed) + "s"}
                </span>
              </>
            )}
          </span>
          {!done && (
            <button
              className="ride-button"
              aria-label="Change demo speed"
              onClick={() =>
                setClock({
                  elapsed: elapsed(clock),
                  since: paused ? null : Date.now(),
                  speed: clock.speed === 4 ? 1 : clock.speed * 2,
                })
              }
            >
              {clock.speed}×
            </button>
          )}
          <button
            className="ride-button"
            aria-label={
              done ? "Replay demo" : paused ? "Resume demo" : "Pause demo"
            }
            onClick={() =>
              setClock({
                elapsed: done ? 0 : elapsed(clock),
                since: done || paused ? Date.now() : null,
                speed: clock.speed,
              })
            }
          >
            {done ? (
              <>
                <RotateCcw size={15} /> Replay
              </>
            ) : paused ? (
              <Play size={15} fill="currentColor" />
            ) : (
              <Pause size={15} fill="currentColor" />
            )}
          </button>
        </div>
      )}
    </>
  );
}
