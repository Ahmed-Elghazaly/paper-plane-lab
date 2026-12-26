/** 2-D points, lines and polygons for the flat-folding engine. */

export interface P2 {
  x: number;
  y: number;
}

export const p2 = (x: number, y: number): P2 => ({ x, y });

/** A directed line through `a` and `b`. "Left" is the side to the left when walking from a to b. */
export interface Line2 {
  a: P2;
  b: P2;
}

export const EPS = 1e-9;

/** Signed distance-like value: > 0 when p is left of the directed line a->b (scaled by |b - a|). */
export function side(line: Line2, p: P2): number {
  return (line.b.x - line.a.x) * (p.y - line.a.y) - (line.b.y - line.a.y) * (p.x - line.a.x);
}

export function signedDistance(line: Line2, p: P2): number {
  const len = Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
  return side(line, p) / len;
}

export function polygonArea(poly: readonly P2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function polygonCentroid(poly: readonly P2[]): P2 {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const cr = p.x * q.y - q.x * p.y;
    a += cr;
    cx += (p.x + q.x) * cr;
    cy += (p.y + q.y) * cr;
  }
  if (Math.abs(a) < 1e-300) return { x: poly[0]?.x ?? 0, y: poly[0]?.y ?? 0 };
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/**
 * Sutherland–Hodgman clip of a convex or concave simple polygon against a half-plane.
 * Keeps the part where sign * signedDistance >= 0 (sign = +1 keeps the left side).
 * Points within `tol` of the line count as on it.
 */
export function clipHalfPlane(poly: readonly P2[], line: Line2, keepLeft: boolean, tol = 1e-9): P2[] {
  const len = Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
  const d = (p: P2): number => {
    const v = side(line, p) / len;
    const s = keepLeft ? v : -v;
    return Math.abs(s) < tol ? 0 : s;
  };
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const dp = d(p);
    const dq = d(q);
    if (dp >= 0) out.push(p);
    if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
      const t = dp / (dp - dq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return dedupe(out);
}

function dedupe(poly: P2[]): P2[] {
  const out: P2[] = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1e-12) out.push(p);
  }
  if (out.length > 1) {
    const f = out[0]!;
    const l = out[out.length - 1]!;
    if (Math.hypot(f.x - l.x, f.y - l.y) <= 1e-12) out.pop();
  }
  return out;
}

/** Reflect p across the (infinite) line. */
export function reflect(line: Line2, p: P2): P2 {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const l2 = dx * dx + dy * dy;
  const t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / l2;
  const fx = line.a.x + dx * t;
  const fy = line.a.y + dy * t;
  return { x: 2 * fx - p.x, y: 2 * fy - p.y };
}

/**
 * The part of the infinite line that lies inside the polygon, as [t0, t1] along a + t (b - a),
 * or null when the line misses the interior (touching along an edge counts as a miss).
 * Works for convex polygons; for concave ones it returns the hull of the crossings.
 */
export function lineThroughPolygon(poly: readonly P2[], line: Line2, tol = 1e-9): [number, number] | null {
  const ts: number[] = [];
  const len = Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
  const ds = poly.map((p) => side(line, p) / len);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const dp = ds[i]!;
    const dq = ds[(i + 1) % poly.length]!;
    if ((dp > tol && dq < -tol) || (dp < -tol && dq > tol)) {
      const s = dp / (dp - dq);
      ts.push(paramOn(line, { x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s }));
    } else if (Math.abs(dp) <= tol) {
      // vertex on the line: a crossing only if the neighbours are on opposite sides
      const prev = ds[(i - 1 + poly.length) % poly.length]!;
      if ((prev > tol && dq < -tol) || (prev < -tol && dq > tol)) ts.push(paramOn(line, p));
    }
  }
  if (ts.length < 2) return null;
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  return t1 - t0 > tol ? [t0, t1] : null;
}

export function paramOn(line: Line2, p: P2): number {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  return ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / (dx * dx + dy * dy);
}

export const pointAt = (line: Line2, t: number): P2 => ({
  x: line.a.x + (line.b.x - line.a.x) * t,
  y: line.a.y + (line.b.y - line.a.y) * t,
});

/** 2-D affine map x' = A x + t, stored as [a, b, c, d, tx, ty] for [[a, b], [c, d]]. */
export type Affine2 = [number, number, number, number, number, number];

export const affineIdentity = (): Affine2 => [1, 0, 0, 1, 0, 0];

export const applyAffine = (m: Affine2, p: P2): P2 => ({
  x: m[0] * p.x + m[1] * p.y + m[4],
  y: m[2] * p.x + m[3] * p.y + m[5],
});

/** m2 after m1 (apply m1 first). */
export function composeAffine(m2: Affine2, m1: Affine2): Affine2 {
  return [
    m2[0] * m1[0] + m2[1] * m1[2],
    m2[0] * m1[1] + m2[1] * m1[3],
    m2[2] * m1[0] + m2[3] * m1[2],
    m2[2] * m1[1] + m2[3] * m1[3],
    m2[0] * m1[4] + m2[1] * m1[5] + m2[4],
    m2[2] * m1[4] + m2[3] * m1[5] + m2[5],
  ];
}

export function invertAffine(m: Affine2): Affine2 {
  const det = m[0] * m[3] - m[1] * m[2];
  const ia = m[3] / det;
  const ib = -m[1] / det;
  const ic = -m[2] / det;
  const id = m[0] / det;
  return [ia, ib, ic, id, -(ia * m[4] + ib * m[5]), -(ic * m[4] + id * m[5])];
}

export function reflectionAffine(line: Line2): Affine2 {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const l2 = dx * dx + dy * dy;
  const a = (dx * dx - dy * dy) / l2;
  const b = (2 * dx * dy) / l2;
  // reflection matrix [[a, b], [b, -a]] about a line through the origin, then shift
  const m: Affine2 = [a, b, b, -a, 0, 0];
  const pa = applyAffine(m, line.a);
  return [a, b, b, -a, line.a.x - pa.x, line.a.y - pa.y];
}
