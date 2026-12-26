/** Small 3-D vector helpers on plain tuples. Allocation-light, used everywhere. */

export type V3 = [number, number, number];

export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const n = norm(a);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const addScaled = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Rodrigues rotation of point p about the axis through `origin` with unit direction `axis`, by `angle` (right-hand rule). */
export function rotateAbout(p: V3, origin: V3, axis: V3, angle: number): V3 {
  const r = sub(p, origin);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = axis;
  const kxr = cross(k, r);
  const kdr = dot(k, r);
  return [
    origin[0] + r[0] * c + kxr[0] * s + k[0] * kdr * (1 - c),
    origin[1] + r[1] * c + kxr[1] * s + k[1] * kdr * (1 - c),
    origin[2] + r[2] * c + kxr[2] * s + k[2] * kdr * (1 - c),
  ];
}

/** Rotate a direction (no translation). */
export const rotateDir = (d: V3, axis: V3, angle: number): V3 => rotateAbout(d, [0, 0, 0], axis, angle);
