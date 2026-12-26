import type { DemoRoute } from "./demo-route";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { GridLayer, type Coords, type DoneCallback } from "leaflet";

// The public OpenFreeMap TileJSON points to a dated release. Resolve it once
// per page and only fetch its tiles from the same known origin.
const root = "https://tiles.openfreemap.org/planet";
let source: Promise<string> | undefined;
function tileTemplate() {
  return (source ??= fetch(root)
    .then(async (response) => {
      if (!response.ok) throw new Error("Map source unavailable");
      const template = (await response.json()).tiles[0];
      if (
        typeof template !== "string" ||
        !/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(
          template,
        )
      )
        throw new Error("Unknown tile source");
      return template;
    })
    .catch((error) => {
      source = undefined;
      throw error;
    }));
}

const areaStyles: Record<string, string> = {
  wood: "#b9dfb7",
  grass: "#d2e9c6",
  park: "#c8e5bd",
  forest: "#beddb3",
  residential: "#ebe9e5",
  hospital: "#f5dfdc",
  industrial: "#e4e1e5",
  commercial: "#eee2df",
  university: "#f8ebda",
  farmland: "#e8edd8",
  cemetery: "#d7e6d1",
};
const roads: Record<string, [number, string]> = {
  motorway: [3.4, "#f7bd79"],
  trunk: [3, "#f9c87b"],
  primary: [2.6, "#ffda8d"],
  secondary: [2.1, "#fff7d9"],
  tertiary: [1.9, "#fff"],
  rail: [1.2, "#c9c5bf"],
  minor: [1.2, "#fff"],
  service: [0.85, "#fff"],
  path: [0.7, "#fff"],
};

// Render a compact street map from actual vector geometry. Canvas also works
// on mobile browsers and inside embedded previews without WebGL.
function draw(
  canvas: HTMLCanvasElement,
  data: ArrayBuffer,
  coords: Coords,
  route?: DemoRoute,
) {
  const ctx = canvas.getContext("2d")!;
  const { layers } = new VectorTile(new PbfReader(data));
  ctx.scale(canvas.width / 256, canvas.height / 256);
  ctx.fillStyle = "#f3f1ec";
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const name of [
    "landuse",
    "landcover",
    "park",
    "water",
    "waterway",
    "transportation",
  ]) {
    const layer = layers[name];
    if (!layer) continue;
    const scale = 256 / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const type = String(feature.properties.class);
      const road = name === "transportation" ? roads[type] : undefined;
      const fill =
        name === "water"
          ? "#a7d8eb"
          : name === "park"
            ? areaStyles.park
            : areaStyles[type];
      if (!road && !fill && name !== "waterway") continue;
      ctx.beginPath();
      for (const line of feature.loadGeometry()) {
        if (!line.length) continue;
        if (road && type !== "rail") route?.addRoad(coords, layer.extent, line);
        ctx.moveTo(line[0].x * scale, line[0].y * scale);
        for (const p of line) ctx.lineTo(p.x * scale, p.y * scale);
      }
      if (road || name === "waterway") {
        const [width, color] = road ?? [1.5, "#a7d8eb"];
        if (width >= 1.9) {
          ctx.lineWidth = width + 0.9;
          ctx.strokeStyle = "#d7cbb9";
          ctx.stroke();
        }
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else if (feature.type === 3) {
        ctx.fillStyle = fill;
        ctx.fill("evenodd");
      }
    }
  }
  const places = layers.place;
  if (!places) return;
  const used: { x: number; y: number; half: number }[] = [];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "#ffffffde";
  ctx.lineWidth = 3;
  for (let i = 0; i < places.length; i++) {
    const feature = places.feature(i);
    const label = String(
      feature.properties["name:en"] || feature.properties.name || "",
    );
    if (!label || label.length > 28) continue;
    const point = feature.loadGeometry()[0][0];
    const x = (point.x * 256) / places.extent,
      y = (point.y * 256) / places.extent;
    if (x < 0 || x > 256 || y < 12 || y > 244) continue;
    const city = feature.properties.class === "city";
    ctx.font = city ? "bold 14px sans-serif" : "500 11px sans-serif";
    const half = ctx.measureText(label).width / 2;
    if (
      x < half + 4 ||
      x > 252 - half ||
      used.some(
        (pos) =>
          Math.abs(pos.y - y) < 25 &&
          Math.abs(pos.x - x) < pos.half + half + 16,
      )
    )
      continue;
    used.push({ x, y, half });
    ctx.fillStyle = city ? "#474543" : "#716d68";
    ctx.strokeText(label, x, y);
    ctx.fillText(label, x, y);
  }
}

export class StreetTiles extends GridLayer {
  private requests = new WeakMap<HTMLElement, AbortController>();
  constructor(public demo?: DemoRoute) {
    super({
      maxNativeZoom: 14,
      maxZoom: 18,
      keepBuffer: 1,
      attribution:
        '<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>',
    });
    this.on("tileunload", (event) => this.requests.get(event.tile)?.abort());
  }
  protected createTile(coords: Coords, done: DoneCallback) {
    const { x, y, z } = coords;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height =
      256 * Math.min(2, Math.ceil(window.devicePixelRatio));
    const controller = new AbortController();
    this.requests.set(canvas, controller);
    tileTemplate()
      .then(async (template) => {
        const url = template
          .replace("{z}", String(z))
          .replace("{x}", String(x))
          .replace("{y}", String(y));
        const response = await fetch(url, {
          signal: controller.signal,
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw new Error("Street data unavailable");
        draw(canvas, await response.arrayBuffer(), coords, this.demo);
        done(undefined, canvas);
      })
      .catch((error) => {
        if (!controller.signal.aborted) done(error, canvas);
      });
    return canvas;
  }
}
