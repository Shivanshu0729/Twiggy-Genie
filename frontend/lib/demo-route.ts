import * as L from "leaflet";

// A small, local sketch of the roads in the displayed tiles. It deliberately
// ignores driving restrictions and must never be used for navigation.
const SIDE = 144;
const margin = 24;
const crs = L.CRS.EPSG3857;
const directions = [
  1,
  -1,
  SIDE,
  -SIDE,
  SIDE + 1,
  SIDE - 1,
  -SIDE + 1,
  -SIDE - 1,
];

export class DemoRoute {
  private readonly origin: L.Point;
  private readonly cell: number;
  private readonly roads = new Uint8Array(SIDE * SIDE);
  private readonly from: L.LatLng;
  private readonly to: L.LatLng;

  constructor(from: L.LatLngTuple, to: L.LatLngTuple) {
    this.from = L.latLng(from);
    this.to = L.latLng(to);
    const a = crs.latLngToPoint(this.from, 0),
      b = crs.latLngToPoint(this.to, 0);
    this.cell = Math.max(a.distanceTo(b), 0.0001) / (SIDE - 2 * margin);
    this.origin = a
      .add(b)
      .divideBy(2)
      .subtract(L.point(SIDE / 2, SIDE / 2).multiplyBy(this.cell));
  }

  addRoad(tile: L.Coords, extent: number, line: { x: number; y: number }[]) {
    const scale = 256 / 2 ** tile.z;
    let prev: L.Point | undefined;
    for (const pt of line) {
      const p = L.point(tile.x + pt.x / extent, tile.y + pt.y / extent)
        .multiplyBy(scale)
        .subtract(this.origin)
        .divideBy(this.cell);
      if (
        prev &&
        Math.min(prev.x, p.x) < SIDE &&
        Math.max(prev.x, p.x) >= 0 &&
        Math.min(prev.y, p.y) < SIDE &&
        Math.max(prev.y, p.y) >= 0
      ) {
        const steps = Math.min(4 * SIDE, Math.ceil(prev.distanceTo(p) * 1.5));
        for (let i = 0; i <= steps; i++) {
          const t = steps ? i / steps : 0;
          const x = Math.round(prev.x + (p.x - prev.x) * t),
            y = Math.round(prev.y + (p.y - prev.y) * t);
          if (x >= 0 && x < SIDE && y >= 0 && y < SIDE)
            this.roads[y * SIDE + x] = 1;
        }
      }
      prev = p;
    }
  }

  // Use a bend even when the street tiles can't load. Keep both pins exact.
  fallback() {
    const a = crs.latLngToPoint(this.from, 0),
      b = crs.latLngToPoint(this.to, 0);
    const v = b.subtract(a),
      n = L.point(-v.y, v.x);
    return [
      [0, 0],
      [0.14, 0.1],
      [0.34, 0.1],
      [0.51, -0.08],
      [0.75, -0.08],
      [1, 0],
    ].map(([t, bend]) =>
      crs.pointToLatLng(a.add(v.multiplyBy(t)).add(n.multiplyBy(bend)), 0),
    );
  }

  private index(p: L.LatLng) {
    const q = crs
      .latLngToPoint(p, 0)
      .subtract(this.origin)
      .divideBy(this.cell)
      .round();
    return q.x + q.y * SIDE;
  }

  // Weighted shortest path on a bounded grid. Crossing a gap costs more than
  // following a street, so a pin inside a building can still be reached.
  trace() {
    const start = this.index(this.from),
      end = this.index(this.to);
    if (start === end || !this.roads.includes(1)) return this.fallback();
    const cost = new Uint32Array(SIDE * SIDE).fill(0xffffffff);
    const parent = new Int32Array(SIDE * SIDE);
    const queue: number[][] = [[start]];
    cost[start] = 0;
    for (let d = 0; d < queue.length; d++) {
      for (const i of queue[d] ?? []) {
        if (i === end) {
          const path: L.Point[] = [];
          for (let j = end; j !== start; j = parent[j])
            path.push(L.point(j % SIDE, Math.floor(j / SIDE)));
          path.push(L.point(start % SIDE, Math.floor(start / SIDE)));
          const points = L.LineUtil.simplify(path.reverse(), 1.2);
          if (points.length < 3) return this.fallback();
          return [
            this.from,
            ...points
              .slice(1, -1)
              .map((p) =>
                crs.pointToLatLng(this.origin.add(p.multiplyBy(this.cell)), 0),
              ),
            this.to,
          ];
        }
        if (cost[i] !== d) continue;
        for (const step of directions) {
          const j = i + step;
          if (
            j < SIDE ||
            j >= SIDE * (SIDE - 1) ||
            j % SIDE === 0 ||
            j % SIDE === SIDE - 1
          )
            continue;
          const diagonal = Math.abs(step) !== 1 && Math.abs(step) !== SIDE;
          const distance = d + (diagonal ? 3 : 2) * (this.roads[j] ? 1 : 5);
          if (distance >= cost[j]) continue;
          cost[j] = distance;
          parent[j] = i;
          (queue[distance] ??= []).push(j);
        }
      }
    }
    return this.fallback();
  }
}

// Interpolate by metres along the route, independent of the number of turns.
export function measure(points: L.LatLng[]) {
  const distances = [0];
  for (let i = 1; i < points.length; i++)
    distances.push(distances[i - 1] + points[i - 1].distanceTo(points[i]));
  const total = distances[distances.length - 1];
  return (progress: number) => {
    const distance = progress * total;
    let i = 1;
    while (i < points.length - 1 && distances[i] < distance) i++;
    const a = points[i - 1],
      b = points[i];
    const t =
      (distance - distances[i - 1]) / (distances[i] - distances[i - 1] || 1);
    const position = L.latLng(
      a.lat + (b.lat - a.lat) * t,
      a.lng + (b.lng - a.lng) * t,
    );
    return {
      position,
      remaining: Math.round(total - distance),
      trail: [position, ...points.slice(i)],
      west: b.lng < a.lng,
    };
  };
}
