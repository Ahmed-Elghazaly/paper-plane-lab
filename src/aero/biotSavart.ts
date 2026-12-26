/** Induced velocities of vortex segments (per unit circulation). */
import type { V3 } from '../core/vec';

const FOUR_PI = 4 * Math.PI;

/**
 * Velocity at p induced by a straight vortex from a to b with circulation gamma, added into out.
 * The vortex has a smooth (Scully-type) core of radius `core` metres: the 1/h singularity
 * becomes h/(h^2 + core^2), which leaves the far field unchanged and keeps nearly
 * coincident segments (where two surfaces meet) from inducing unbounded velocities.
 */
export function segmentInto(out: V3, p: V3, a: V3, b: V3, gamma = 1, core = 2e-4): void {
  const r1x = p[0] - a[0];
  const r1y = p[1] - a[1];
  const r1z = p[2] - a[2];
  const r2x = p[0] - b[0];
  const r2y = p[1] - b[1];
  const r2z = p[2] - b[2];
  const cx = r1y * r2z - r1z * r2y;
  const cy = r1z * r2x - r1x * r2z;
  const cz = r1x * r2y - r1y * r2x;
  const c2 = cx * cx + cy * cy + cz * cz;
  const r0x = b[0] - a[0];
  const r0y = b[1] - a[1];
  const r0z = b[2] - a[2];
  const l2 = r0x * r0x + r0y * r0y + r0z * r0z;
  if (l2 === 0) return;
  const r1 = Math.sqrt(r1x * r1x + r1y * r1y + r1z * r1z);
  const r2 = Math.sqrt(r2x * r2x + r2y * r2y + r2z * r2z);
  if (r1 === 0 || r2 === 0) return;
  const den = c2 + core * core * l2;
  if (den === 0) return;
  const k =
    (gamma / (FOUR_PI * den)) *
    (r0x * (r1x / r1 - r2x / r2) + r0y * (r1y / r1 - r2y / r2) + r0z * (r1z / r1 - r2z / r2));
  out[0] += k * cx;
  out[1] += k * cy;
  out[2] += k * cz;
}

/** Semi-infinite vortex starting at a and running to infinity along unit direction d (same smooth core). */
export function semiInfiniteInto(out: V3, p: V3, a: V3, d: V3, gamma = 1, core = 2e-4): void {
  const rx = p[0] - a[0];
  const ry = p[1] - a[1];
  const rz = p[2] - a[2];
  const cx = d[1] * rz - d[2] * ry;
  const cy = d[2] * rx - d[0] * rz;
  const cz = d[0] * ry - d[1] * rx;
  const c2 = cx * cx + cy * cy + cz * cz;
  const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
  if (r === 0) return;
  const den = c2 + core * core;
  if (den === 0) return;
  const k = (gamma / (FOUR_PI * den)) * (1 + (d[0] * rx + d[1] * ry + d[2] * rz) / r);
  out[0] += k * cx;
  out[1] += k * cy;
  out[2] += k * cz;
}
