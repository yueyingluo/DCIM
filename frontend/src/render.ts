import type { Entity, Rect } from "./model";
export interface Camera {
  x: number;
  y: number;
  z: number;
}
export function union(rects: Rect[]): Rect {
  return rects.reduce((a, r) => [
    Math.min(a[0], r[0]),
    Math.min(a[1], r[1]),
    Math.max(a[2], r[2]),
    Math.max(a[3], r[3]),
  ]);
}
export function expand([l, t, r, b]: Rect, f: number): Rect {
  const w = (r - l) * f,
    h = (b - t) * f;
  return [l - w, t - h, r + w, b + h];
}
export function view(
  [l, t, r, b]: Rect,
  w: number,
  h: number,
  cam: Camera = { x: 0, y: 0, z: 1 },
  pad = 0,
) {
  const k = Math.min((w - pad * 2) / (r - l), (h - pad * 2) / (b - t)) * cam.z;
  const x = (w - k * (l + r)) / 2 + cam.x,
    y = (h - k * (t + b)) / 2 + cam.y;
  return {
    k,
    x,
    y,
    point: (u: number, v: number) => [x + u * k, y + v * k],
    world: (u: number, v: number) => [(u - x) / k, (v - y) / k],
  };
}
// Bounding boxes are indexed once. Adjacent sheets are clipped in model coordinates.
export class Drawing {
  entries: { rect: Rect; e: Entity }[];
  constructor(items: Entity[]) {
    this.entries = items.map((e) => {
      const [, h, pts, s, a = 0, width = 1] = e;
      let l = pts[0],
        r = l,
        t = pts[1],
        b = t;
      for (let i = 2; i < pts.length; i += 2) {
        l = Math.min(l, pts[i]);
        t = Math.min(t, pts[i + 1]);
        r = Math.max(r, pts[i]);
        b = Math.max(b, pts[i + 1]);
      }
      if (s) {
        const len = h * width * s.length * 1.3;
        const dx = Math.cos(a) * len,
          dy = -Math.sin(a) * len;
        l += Math.min(dx, 0) - h;
        r += Math.max(dx, 0) + h;
        t += Math.min(dy, 0) - h;
        b += Math.max(dy, 0) + h;
      }
      return { rect: [l, t, r, b], e };
    });
  }
  select([l, t, r, b]: Rect) {
    return this.entries.filter(
      ({ rect: q }) => !(q[0] > r || q[1] > b || q[2] < l || q[3] < t),
    );
  }
}
export function surface(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ratio = Math.max(1.5, Math.min(3, devicePixelRatio));
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  c.scale(ratio, ratio);
  return { c, w, h };
}
export function paint(
  c: CanvasRenderingContext2D,
  entries: Drawing["entries"],
  v: ReturnType<typeof view>,
  clip: Rect,
  small = false,
  mono = false,
) {
  const { x, y, k } = v;
  const [l, t, r, b] = clip;
  c.save();
  c.beginPath();
  c.rect(x + k * l, y + k * t, (r - l) * k, (b - t) * k);
  c.clip();
  c.lineJoin = "round";
  c.lineCap = "round";
  for (const { e } of entries) {
    const [, weight, p, s, angle = 0, scale = 1] = e;
    const u = x + p[0] * k,
      z = y + p[1] * k;
    if (s) {
      if (p[0] < l - 1 || p[0] > r + 1 || p[1] < t - 1 || p[1] > b + 1)
        continue;
      const h = k * weight;
      if (h < 0.45) continue;
      c.save();
      c.translate(u, z);
      c.rotate(-angle);
      c.fillStyle = mono ? "#172e45" : h > 9 ? "#005c70" : "#0b687b";
      const size = Math.max(h * 1.16, 12);
      c.scale((scale * h * 1.16) / size, (h * 1.16) / size);
      c.font = size + 'px Arial, "PingFang SC","Microsoft YaHei", sans-serif';
      c.fillText(s, 0, 0);
      c.restore();
    } else {
      c.lineWidth = Math.min(
        25,
        Math.max(small ? 0.37 : Math.min(1.45, 0.55 + k * 8), weight * k),
      );
      c.strokeStyle = mono ? "#23374b" : weight > 0 ? "#047b85" : "#213e59";
      c.beginPath();
      c.moveTo(u, z);
      for (let i = 2; i < p.length; i += 2)
        c.lineTo(x + p[i] * k, y + p[i + 1] * k);
      if (weight < 0) {
        c.fillStyle = c.strokeStyle;
        c.fill();
      } else c.stroke();
    }
  }
  c.restore();
}
