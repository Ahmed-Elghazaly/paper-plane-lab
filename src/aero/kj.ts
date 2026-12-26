/** Direct Kutta–Joukowski evaluation on a lattice (reference implementation; the flight model uses quadratic forms built from it). */
import { type V3, add, cross } from '../core/vec';
import type { Lattice } from './lattice';

export type State6 = [number, number, number, number, number, number];

/** Air velocity relative to the body point r for motion state s. */
export function relVel(s: State6, r: V3): V3 {
  const w = cross([s[3], s[4], s[5]], r);
  return [-(s[0] + w[0]), -(s[1] + w[1]), -(s[2] + w[2])];
}

export interface SegForce {
  f: V3;
  gamma: number;
}

/** Kutta–Joukowski force on every surface segment (newtons, for air density rho). */
export function segmentForces(lat: Lattice, s: State6, rho: number): SegForce[] {
  return lat.segs.map((sg, idx) => {
    let gamma = 0;
    const v: V3 = relVel(s, sg.mid);
    for (let k = 0; k < 6; k++) {
      const sk = s[k]!;
      if (sk === 0) continue;
      gamma += sk * lat.segGamma[k]![idx]!;
      const vk = lat.segVind[k]!;
      v[0] += sk * vk[idx * 3]!;
      v[1] += sk * vk[idx * 3 + 1]!;
      v[2] += sk * vk[idx * 3 + 2]!;
    }
    const f = cross(v, sg.dl);
    return { f: [rho * gamma * f[0], rho * gamma * f[1], rho * gamma * f[2]], gamma };
  });
}

/** Total potential-flow (full leading-edge suction) force and moment about the origin. */
export function totalKJ(lat: Lattice, s: State6, rho: number): { force: V3; moment: V3 } {
  let force: V3 = [0, 0, 0];
  let moment: V3 = [0, 0, 0];
  segmentForces(lat, s, rho).forEach(({ f }, i) => {
    force = add(force, f);
    moment = add(moment, cross(lat.segs[i]!.mid, f));
  });
  return { force, moment };
}

/** Ring circulations for state s. */
export function ringGamma(lat: Lattice, s: State6): Float64Array {
  const n = lat.panels.length;
  const g = new Float64Array(n);
  for (let k = 0; k < 6; k++) {
    const sk = s[k]!;
    if (sk === 0) continue;
    const u = lat.unitGamma[k]!;
    for (let i = 0; i < n; i++) g[i]! += sk * u[i]!;
  }
  return g;
}
