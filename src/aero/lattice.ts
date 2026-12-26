/**
 * Vortex-ring lattice (after Katz & Plotkin, "Low-Speed Aerodynamics", 2nd ed., ch. 12).
 *
 * Every lifting surface is a grid of quadrilateral panels. Each panel carries a vortex
 * ring whose front edge lies at the panel's quarter chord; the boundary condition (no
 * flow through the surface) is applied at the three-quarter-chord collocation point, and
 * the last row's rings shed straight trailing vortices downstream, which enforces the
 * Kutta condition at the trailing edge. Forces come from the Kutta–Joukowski law on every
 * vortex segment that lies on the surface, using the full local velocity there.
 *
 * All vectors are in body axes: origin at the centre of mass, x forward, y right, z down.
 * The motion state is s = (u, v, w, p, q, r): the velocity of the centre of mass and the
 * body rates. The air's velocity relative to a body point r is -(V + omega x r).
 */
import { type V3, cross, dot, norm, sub, unit } from '../core/vec';
import { type LU, luFactor, luSolve } from '../core/linalg';
import { segmentInto, semiInfiniteInto } from './biotSavart';

export type SurfaceKind = 'wing' | 'keel';

export interface SurfaceGrid {
  kind: SurfaceKind;
  /** nodes[i][j]: i across the span (or up the keel), j from leading edge (0) to trailing edge. */
  nodes: V3[][];
  /** Optional per-panel normal override (deflected elevators), indexed [i][j]. */
  normals?: (V3 | null)[][];
  /** Whether the first / last span stations are free edges (tips, keel bottom). */
  freeFirst: boolean;
  freeLast: boolean;
}

export interface Panel {
  surface: number;
  i: number;
  j: number;
  corners: [V3, V3, V3, V3];
  ring: [V3, V3, V3, V3];
  colloc: V3;
  centre: V3;
  normal: V3;
  area: number;
  lastRow: boolean;
  strip: number;
}

export type SegKind = 'bound' | 'chord' | 'edge';

export interface Seg {
  a: V3;
  b: V3;
  mid: V3;
  dl: V3;
  kind: SegKind;
  /** Net circulation = sum of coef * ring circulation. */
  rings: { panel: number; coef: number }[];
  /** Normal used to split the force into normal and in-plane parts. */
  normal: V3;
  /** Strip shares: a chordwise segment is split between its two strips. */
  strips: { strip: number; w: number }[];
}

export interface Strip {
  surface: number;
  i: number;
  panels: number[];
  /** Leading-edge sweep relative to the plane normal to x, radians. */
  sweep: number;
  chord: number;
  area: number;
  normal: V3;
  leMid: V3;
}

export interface Lattice {
  surfaces: SurfaceGrid[];
  panels: Panel[];
  segs: Seg[];
  strips: Strip[];
  wake: V3;
  lu: LU;
  /** Ring circulations for each unit motion state (6 x nPanels). */
  unitGamma: Float64Array[];
  /** Net segment circulations for each unit state (6 x nSegs). */
  segGamma: Float64Array[];
  /** Induced velocity at each segment midpoint for each unit state (6 x nSegs x 3). */
  segVind: Float64Array[];
}

/** Velocity of the air relative to the body at r, for unit state k (0..5). */
export function unitRelVel(k: number, r: V3): V3 {
  switch (k) {
    case 0:
      return [-1, 0, 0];
    case 1:
      return [0, -1, 0];
    case 2:
      return [0, 0, -1];
    case 3:
      return cross([-1, 0, 0], r); // -(e_x x r)
    case 4:
      return cross([0, -1, 0], r);
    default:
      return cross([0, 0, -1], r);
  }
}

export function buildLattice(surfaces: SurfaceGrid[], core = 2e-4): Lattice {
  const panels: Panel[] = [];
  const strips: Strip[] = [];
  const panelIndex: number[][][] = [];
  const ringNodes: V3[][][] = [];
  surfaces.forEach((sg, si) => {
    const P = sg.nodes;
    const ns = P.length - 1;
    const nc = P[0]!.length - 1;
    const R: V3[][] = P.map((row) =>
      row.map((p, j) => {
        if (j < nc) {
          const q = row[j + 1]!;
          return [p[0] + 0.25 * (q[0] - p[0]), p[1] + 0.25 * (q[1] - p[1]), p[2] + 0.25 * (q[2] - p[2])];
        }
        const o = row[j - 1]!;
        return [p[0] + 0.25 * (p[0] - o[0]), p[1] + 0.25 * (p[1] - o[1]), p[2] + 0.25 * (p[2] - o[2])];
      }),
    );
    ringNodes.push(R);
    const idx: number[][] = [];
    for (let i = 0; i < ns; i++) {
      const row: number[] = [];
      const strip: Strip = {
        surface: si,
        i,
        panels: [],
        sweep: 0,
        chord: 0,
        area: 0,
        normal: [0, 0, 0],
        leMid: [0, 0, 0],
      };
      for (let j = 0; j < nc; j++) {
        const c0 = P[i]![j]!;
        const c1 = P[i + 1]![j]!;
        const c2 = P[i + 1]![j + 1]!;
        const c3 = P[i]![j + 1]!;
        const d1 = sub(c2, c0);
        const d2 = sub(c3, c1);
        const nGeom = cross(d2, d1);
        const area = norm(nGeom) / 2;
        const normal = sg.normals?.[i]?.[j] ?? unit(nGeom);
        const q0: V3 = [c0[0] + 0.75 * (c3[0] - c0[0]), c0[1] + 0.75 * (c3[1] - c0[1]), c0[2] + 0.75 * (c3[2] - c0[2])];
        const q1: V3 = [c1[0] + 0.75 * (c2[0] - c1[0]), c1[1] + 0.75 * (c2[1] - c1[1]), c1[2] + 0.75 * (c2[2] - c1[2])];
        const colloc: V3 = [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, (q0[2] + q1[2]) / 2];
        const centre: V3 = [
          (c0[0] + c1[0] + c2[0] + c3[0]) / 4,
          (c0[1] + c1[1] + c2[1] + c3[1]) / 4,
          (c0[2] + c1[2] + c2[2] + c3[2]) / 4,
        ];
        const pIdx = panels.length;
        panels.push({
          surface: si,
          i,
          j,
          corners: [c0, c1, c2, c3],
          ring: [R[i]![j]!, R[i + 1]![j]!, R[i + 1]![j + 1]!, R[i]![j + 1]!],
          colloc,
          centre,
          normal,
          area,
          lastRow: j === nc - 1,
          strip: strips.length,
        });
        row.push(pIdx);
        strip.panels.push(pIdx);
        strip.area += area;
      }
      const le0 = P[i]![0]!;
      const le1 = P[i + 1]![0]!;
      const te0 = P[i]![nc]!;
      const te1 = P[i + 1]![nc]!;
      strip.chord = (norm(sub(le0, te0)) + norm(sub(le1, te1))) / 2;
      const e = sub(le1, le0);
      strip.sweep = Math.atan2(Math.abs(e[0]), Math.hypot(e[1], e[2]));
      strip.normal = panels[row[0]!]!.normal;
      strip.leMid = [(le0[0] + le1[0]) / 2, (le0[1] + le1[1]) / 2, (le0[2] + le1[2]) / 2];
      strips.push(strip);
      idx.push(row);
    }
    panelIndex.push(idx);
  });

  const wake: V3 = [-1, 0, 0];
  const n = panels.length;

  // influence of ring k (unit circulation) at point p, into out
  const ringInto = (out: V3, p: V3, k: number): void => {
    const pn = panels[k]!;
    const [A, B, C, D] = pn.ring;
    segmentInto(out, p, A, B, 1, core);
    segmentInto(out, p, B, C, 1, core);
    segmentInto(out, p, D, A, 1, core);
    if (pn.lastRow) {
      semiInfiniteInto(out, p, C, wake, 1, core);
      semiInfiniteInto(out, p, D, wake, -1, core);
    } else segmentInto(out, p, C, D, 1, core);
  };

  const A = new Float64Array(n * n);
  const tmp: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const pi = panels[i]!;
    for (let k = 0; k < n; k++) {
      tmp[0] = tmp[1] = tmp[2] = 0;
      ringInto(tmp, pi.colloc, k);
      A[i * n + k] = dot(tmp, pi.normal);
    }
  }
  const lu = luFactor(A, n);
  const unitGamma: Float64Array[] = [];
  for (let k = 0; k < 6; k++) {
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = -dot(unitRelVel(k, panels[i]!.colloc), panels[i]!.normal);
    unitGamma.push(luSolve(lu, rhs));
  }

  // segments on the surfaces
  const segs: Seg[] = [];
  surfaces.forEach((sg, si) => {
    const R = ringNodes[si]!;
    const idx = panelIndex[si]!;
    const ns = R.length - 1;
    const nc = R[0]!.length - 1;
    const stripOf = (i: number) => panels[idx[i]![0]!]!.strip;
    // spanwise (bound) segments
    for (let i = 0; i < ns; i++)
      for (let j = 0; j < nc; j++) {
        const a = R[i]![j]!;
        const b = R[i + 1]![j]!;
        const rings = [{ panel: idx[i]![j]!, coef: 1 }];
        if (j > 0) rings.push({ panel: idx[i]![j - 1]!, coef: -1 });
        segs.push(seg(a, b, 'bound', rings, panels[idx[i]![j]!]!.normal, [{ strip: stripOf(i), w: 1 }]));
      }
    // chordwise segments
    for (let i = 0; i <= ns; i++)
      for (let j = 0; j < nc; j++) {
        const a = R[i]![j]!;
        const b = R[i]![j + 1]!;
        const rings: { panel: number; coef: number }[] = [];
        if (i > 0) rings.push({ panel: idx[i - 1]![j]!, coef: 1 });
        if (i < ns) rings.push({ panel: idx[i]![j]!, coef: -1 });
        const free = (i === 0 && sg.freeFirst) || (i === ns && sg.freeLast);
        const nb = i > 0 && i < ns;
        const normal = nb
          ? unit([
              panels[idx[i - 1]![j]!]!.normal[0] + panels[idx[i]![j]!]!.normal[0],
              panels[idx[i - 1]![j]!]!.normal[1] + panels[idx[i]![j]!]!.normal[1],
              panels[idx[i - 1]![j]!]!.normal[2] + panels[idx[i]![j]!]!.normal[2],
            ])
          : panels[idx[i === 0 ? 0 : ns - 1]![j]!]!.normal;
        const shares = nb
          ? [
              { strip: stripOf(i - 1), w: 0.5 },
              { strip: stripOf(i), w: 0.5 },
            ]
          : [{ strip: stripOf(i === 0 ? 0 : ns - 1), w: 1 }];
        segs.push(seg(a, b, free ? 'edge' : 'chord', rings, normal, shares));
      }
  });

  const segGamma: Float64Array[] = [];
  const segVind: Float64Array[] = [];
  const nsg = segs.length;
  // induced velocity at each segment midpoint from each ring (unit), reused for the six states
  const infl = new Float64Array(nsg * n * 3);
  for (let s = 0; s < nsg; s++) {
    const p = segs[s]!.mid;
    for (let k = 0; k < n; k++) {
      tmp[0] = tmp[1] = tmp[2] = 0;
      ringInto(tmp, p, k);
      const o = (s * n + k) * 3;
      infl[o] = tmp[0];
      infl[o + 1] = tmp[1];
      infl[o + 2] = tmp[2];
    }
  }
  for (let k = 0; k < 6; k++) {
    const g = unitGamma[k]!;
    const sgk = new Float64Array(nsg);
    const vk = new Float64Array(nsg * 3);
    for (let s = 0; s < nsg; s++) {
      let acc = 0;
      for (const r of segs[s]!.rings) acc += r.coef * g[r.panel]!;
      sgk[s] = acc;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      for (let q = 0; q < n; q++) {
        const o = (s * n + q) * 3;
        const gq = g[q]!;
        vx += infl[o]! * gq;
        vy += infl[o + 1]! * gq;
        vz += infl[o + 2]! * gq;
      }
      vk[s * 3] = vx;
      vk[s * 3 + 1] = vy;
      vk[s * 3 + 2] = vz;
    }
    segGamma.push(sgk);
    segVind.push(vk);
  }
  return { surfaces, panels, segs, strips, wake, lu, unitGamma, segGamma, segVind };
}

function seg(a: V3, b: V3, kind: SegKind, rings: Seg['rings'], normal: V3, strips: Seg['strips']): Seg {
  return {
    a,
    b,
    mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    dl: sub(b, a),
    kind,
    rings,
    normal,
    strips,
  };
}

/** Induced velocity at an arbitrary point for given ring circulations (for tests and plots). */
export function inducedAt(lat: Lattice, p: V3, gamma: ArrayLike<number>, core = 2e-4): V3 {
  const out: V3 = [0, 0, 0];
  lat.panels.forEach((pn, k) => {
    const g = gamma[k]!;
    if (g === 0) return;
    const [A, B, C, D] = pn.ring;
    segmentInto(out, p, A, B, g, core);
    segmentInto(out, p, B, C, g, core);
    segmentInto(out, p, D, A, g, core);
    if (pn.lastRow) {
      semiInfiniteInto(out, p, C, lat.wake, g, core);
      semiInfiniteInto(out, p, D, lat.wake, -g, core);
    } else segmentInto(out, p, C, D, g, core);
  });
  return out;
}
