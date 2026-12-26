/**
 * Added (virtual) mass of the paper: the air that has to be accelerated with it.
 *
 * Potential flow round a thin sheet moving with unit velocity in each of its six
 * degrees of freedom is found with a doublet sheet (vortex rings on the panel edges,
 * no wake), solving for zero relative normal flow at the panel centres. The added-mass
 * matrix is then M_lk = rho * sum_i mu_k,i (U_l . n)_i A_i (Lamb, "Hydrodynamics", §120;
 * Newman, "Marine Hydrodynamics", ch. 4). For a circular disc the exact value is
 * 8/3 rho a^3, which the tests check.
 */
import { type V3, cross, dot, norm, sub, unit } from '../core/vec';
import { luFactor, luSolve } from '../core/linalg';
import { segmentInto } from './biotSavart';
import type { SurfaceGrid } from './lattice';

/** Body velocity at r for unit motion k (u, v, w, p, q, r). */
function unitBodyVel(k: number, r: V3): V3 {
  switch (k) {
    case 0:
      return [1, 0, 0];
    case 1:
      return [0, 1, 0];
    case 2:
      return [0, 0, 1];
    case 3:
      return cross([1, 0, 0], r);
    case 4:
      return cross([0, 1, 0], r);
    default:
      return cross([0, 0, 1], r);
  }
}

/** 6 x 6 added-mass matrix (row-major) about the body origin, in body axes. */
export function addedMass(surfaces: SurfaceGrid[], rho: number): number[] {
  const panels: { c: [V3, V3, V3, V3]; ctr: V3; n: V3; area: number }[] = [];
  for (const g of surfaces) {
    const P = g.nodes;
    for (let i = 0; i + 1 < P.length; i++)
      for (let j = 0; j + 1 < P[0]!.length; j++) {
        const c0 = P[i]![j]!;
        const c1 = P[i + 1]![j]!;
        const c2 = P[i + 1]![j + 1]!;
        const c3 = P[i]![j + 1]!;
        const nG = cross(sub(c3, c1), sub(c2, c0));
        const area = norm(nG) / 2;
        if (area < 1e-14) continue;
        panels.push({
          c: [c0, c1, c2, c3],
          ctr: [
            (c0[0] + c1[0] + c2[0] + c3[0]) / 4,
            (c0[1] + c1[1] + c2[1] + c3[1]) / 4,
            (c0[2] + c1[2] + c2[2] + c3[2]) / 4,
          ],
          n: unit(nG),
          area,
        });
      }
  }
  const n = panels.length;
  const A = new Float64Array(n * n);
  const v: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const pi = panels[i]!;
    for (let k = 0; k < n; k++) {
      const [a, b, c, d] = panels[k]!.c;
      v[0] = v[1] = v[2] = 0;
      segmentInto(v, pi.ctr, a, b);
      segmentInto(v, pi.ctr, b, c);
      segmentInto(v, pi.ctr, c, d);
      segmentInto(v, pi.ctr, d, a);
      A[i * n + k] = dot(v, pi.n);
    }
  }
  const lu = luFactor(A, n);
  const mu: Float64Array[] = [];
  for (let k = 0; k < 6; k++) {
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = dot(unitBodyVel(k, panels[i]!.ctr), panels[i]!.n);
    mu.push(luSolve(lu, rhs));
  }
  const M = new Array<number>(36).fill(0);
  for (let l = 0; l < 6; l++)
    for (let k = 0; k < 6; k++) {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const p = panels[i]!;
        s += mu[k]![i]! * dot(unitBodyVel(l, p.ctr), p.n) * p.area;
      }
      M[l * 6 + k] = rho * s;
    }
  // the sign of the doublet strength depends on the ring orientation: kinetic energy is positive
  const tr = M[0]! + M[7]! + M[14]! + M[21]! + M[28]! + M[35]!;
  const sign = tr < 0 ? -1 : 1;
  const out = new Array<number>(36).fill(0);
  for (let l = 0; l < 6; l++) for (let k = 0; k < 6; k++) out[l * 6 + k] = (sign * (M[l * 6 + k]! + M[k * 6 + l]!)) / 2;
  return out;
}
