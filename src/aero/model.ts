/**
 * The aerodynamic model of a paper plane: forces and moments for any motion state.
 *
 * 1. Potential flow on the vortex lattice gives, for every surface segment, the
 *    Kutta–Joukowski force. Paper has sharp edges, so the flow cannot turn round them and
 *    the leading-edge suction (the in-plane part of those forces) is lost: only the part
 *    normal to the paper is kept.
 * 2. The suction analogy (Polhamus 1966 for leading edges, Lamar 1974 for side edges)
 *    returns the lost suction as extra normal force from the vortices that roll up over
 *    sharp edges: at every swept leading edge (weighted by how swept it is) and at every
 *    free side edge (wing tips, keel bottom).
 * 3. Laminar (Blasius) skin friction on both faces of the paper.
 * 4. Past the stall, the flow separates from the whole wing and each panel feels a
 *    flat-plate normal force, CN90 * |V| * Vn. The two regimes are blended with the
 *    smooth switch of Li et al. (2022), centred on the stall angle.
 *
 * The potential-flow part is exactly quadratic in the state, so it is precomputed as
 * 6 x 6 quadratic forms; evaluating the whole model costs a few thousand operations.
 */
import { type V3, cross, dot, norm, sub } from '../core/vec';
import { type Lattice, type SurfaceGrid, buildLattice, unitRelVel } from './lattice';
import { type State6, segmentForces } from './kj';

export interface Atmosphere {
  rho: number;
  nu: number;
}

/** Air at 20 °C and sea level (ISO 2533 density at 20 °C, kinematic viscosity 1.516e-5 m^2/s). */
export const AIR: Atmosphere = { rho: 1.204, nu: 1.516e-5 };

export interface AeroParams {
  /** Section lift coefficient at which an unswept sharp leading edge stalls (calibrated, see docs/ACCURACY.md). */
  clMax: number;
  /** Half-width of the stall switch, radians: fully attached below alpha0 - width, separated above alpha0 + width. */
  stallWidth: number;
  /**
   * Half-width when the stall is vortex breakdown, which creeps from the trailing edge to the
   * apex over a range of angles rather than happening at once (6°, the width Li et al. 2022 use).
   */
  breakdownWidth: number;
  /** Leading-edge sweep below which no stable vortex forms, and above which it is fully formed. */
  vortexSweep0: number;
  vortexSweep1: number;
  /** Trailing-edge vortex-breakdown angle at two sweeps (calibration points), radians. */
  breakdown: [sweep: number, alpha: number][];
  /** Reynolds number below which the friction law is held constant. */
  reMin: number;
}

const deg = Math.PI / 180;

export const DEFAULT_AERO: AeroParams = {
  clMax: 0.82,
  stallWidth: 3 * deg,
  breakdownWidth: 6 * deg,
  vortexSweep0: 45 * deg,
  vortexSweep1: 60 * deg,
  breakdown: [
    [67.5 * deg, 30 * deg], // the A4 dart stalls at about 30° (Ng et al. 2009, water tunnel)
    [80 * deg, 38.25 * deg], // vortex breakdown reaches the trailing edge at 38–38.5° (Wentz & Kohlman 1968)
  ],
  reMin: 2000,
};

/**
 * Normal-force coefficient of a flat plate square to the flow, by aspect ratio
 * (Hoerner, "Fluid-Dynamic Drag", 1965, ch. 3: 1.17 to 1.2 up to aspect ratio 5,
 * rising towards 1.98 for a two-dimensional plate). Linear in between the table points.
 */
const CN90_TABLE: [number, number][] = [
  [1, 1.17],
  [5, 1.2],
  [10, 1.29],
  [20, 1.5],
  [1000, 1.98],
];
export function cn90(aspect: number): number {
  if (aspect <= CN90_TABLE[0]![0]) return CN90_TABLE[0]![1];
  for (let i = 1; i < CN90_TABLE.length; i++) {
    const [a1, c1] = CN90_TABLE[i]!;
    const [a0, c0] = CN90_TABLE[i - 1]!;
    if (aspect <= a1) return c0 + ((c1 - c0) * (aspect - a0)) / (a1 - a0);
  }
  return 1.98;
}

type Q = Float64Array; // 36 x 3 (vector quadratic form) or 36 (scalar)

interface StripTerm {
  strip: number;
  /** Relative-velocity matrix at the point of action: the vortex force is on the side the air pushes towards. */
  B: Float64Array;
  S: Q; // in-plane force, vector form
  N: Q; // normal force along the strip normal, scalar form
  /** Normal force on the strip's bound (spanwise) segments only: its sign says which side the strip is loaded on. */
  Nb: Q;
  normal: V3;
  at: V3;
  weight: number; // vortex-lift weight from the leading-edge sweep
}

interface EdgeTerm {
  E: Q; // in-plane force, vector form
  B: Float64Array;
  strip: number;
  normal: V3;
  at: V3;
}

interface ViscTerm {
  B: Float64Array; // relative velocity at the strip centre, 3 x 6
  normal: V3;
  at: V3;
  area: number;
  chord: number;
}

interface PostTerm {
  B: Float64Array; // 3 x 6
  normal: V3;
  at: V3;
  area: number;
  cn: number;
  wing: boolean;
}

export interface AeroModel {
  lattice: Lattice;
  atm: Atmosphere;
  params: AeroParams;
  sRef: number;
  cRef: number;
  bRef: number;
  /** Stall angle used by the switch (radians), and how it was found. */
  alpha0: number;
  /** Half-width of the stall switch for this plane, radians. */
  width: number;
  alphaSectionStall: number;
  alphaBreakdown: number;
  vortexShare: number;
  qFn: Q;
  qMn: Q;
  strips: StripTerm[];
  edges: EdgeTerm[];
  visc: ViscTerm[];
  post: PostTerm[];
  /** Forward shift of the post-stall centre of pressure at the stall (Li et al.: 0.2 chord ahead of centre). */
  postShift: number;
}

export interface AeroResult {
  force: V3;
  moment: V3;
  alpha: number;
  beta: number;
  attached: number; // the switch value f (1 = attached, 0 = fully separated)
  parts: { potential: V3; vortex: V3; friction: V3; post: V3 };
}

/** Quadratic form value: sum over k, l of s_k s_l Q[k][l] (vector). */
function qv(qf: Q, s: State6): V3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let k = 0; k < 6; k++) {
    const sk = s[k]!;
    if (sk === 0) continue;
    for (let l = 0; l < 6; l++) {
      const w = sk * s[l]!;
      if (w === 0) continue;
      const o = (k * 6 + l) * 3;
      x += w * qf[o]!;
      y += w * qf[o + 1]!;
      z += w * qf[o + 2]!;
    }
  }
  return [x, y, z];
}

function qs(qf: Q, s: State6): number {
  let acc = 0;
  for (let k = 0; k < 6; k++) {
    const sk = s[k]!;
    if (sk === 0) continue;
    for (let l = 0; l < 6; l++) acc += sk * s[l]! * qf[k * 6 + l]!;
  }
  return acc;
}

const lin3 = (B: Float64Array, s: State6): V3 => {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let k = 0; k < 6; k++) {
    const sk = s[k]!;
    x += B[k]! * sk;
    y += B[6 + k]! * sk;
    z += B[12 + k]! * sk;
  }
  return [x, y, z];
};

function velMatrix(r: V3): Float64Array {
  const B = new Float64Array(18);
  for (let k = 0; k < 6; k++) {
    const v = unitRelVel(k, r);
    B[k] = v[0];
    B[6 + k] = v[1];
    B[12 + k] = v[2];
  }
  return B;
}

export interface BuildInput {
  surfaces: SurfaceGrid[];
  sRef: number;
  cRef: number;
  bRef: number;
  atm?: Atmosphere;
  params?: AeroParams;
}

export function buildAeroModel(input: BuildInput): AeroModel {
  const atm = input.atm ?? AIR;
  const params = input.params ?? DEFAULT_AERO;
  const lat = buildLattice(input.surfaces);
  const nseg = lat.segs.length;
  const rho = atm.rho;

  // per segment: unit relative velocity (motion + induced) at the midpoint, 3 x 6
  const segB: Float64Array[] = lat.segs.map((sg, i) => {
    const B = velMatrix(sg.mid);
    for (let k = 0; k < 6; k++) {
      const vk = lat.segVind[k]!;
      B[k]! += vk[i * 3]!;
      B[6 + k]! += vk[i * 3 + 1]!;
      B[12 + k]! += vk[i * 3 + 2]!;
    }
    return B;
  });

  // quadratic form of each segment's force: Q[k][l] = rho g_k (B_l x dl)
  const segQ = (i: number): Q => {
    const sg = lat.segs[i]!;
    const B = segB[i]!;
    const out = new Float64Array(108);
    for (let l = 0; l < 6; l++) {
      const c = cross([B[l]!, B[6 + l]!, B[12 + l]!], sg.dl);
      for (let k = 0; k < 6; k++) {
        const g = rho * lat.segGamma[k]![i]!;
        const o = (k * 6 + l) * 3;
        out[o] = g * c[0];
        out[o + 1] = g * c[1];
        out[o + 2] = g * c[2];
      }
    }
    return out;
  };

  const qFn = new Float64Array(108);
  const qMn = new Float64Array(108);
  const stripS = lat.strips.map(() => new Float64Array(108));
  const stripN = lat.strips.map(() => new Float64Array(36));
  const stripNb = lat.strips.map(() => new Float64Array(36));
  const edges: EdgeTerm[] = [];
  for (let i = 0; i < nseg; i++) {
    const sg = lat.segs[i]!;
    const q = segQ(i);
    const n = sg.normal;
    const r = sg.mid;
    const inPlane = new Float64Array(108);
    for (let kl = 0; kl < 36; kl++) {
      const o = kl * 3;
      const f: V3 = [q[o]!, q[o + 1]!, q[o + 2]!];
      const fn = dot(f, n);
      const fnv: V3 = [fn * n[0], fn * n[1], fn * n[2]];
      qFn[o]! += fnv[0];
      qFn[o + 1]! += fnv[1];
      qFn[o + 2]! += fnv[2];
      const m = cross(r, fnv);
      qMn[o]! += m[0];
      qMn[o + 1]! += m[1];
      qMn[o + 2]! += m[2];
      inPlane[o] = f[0] - fnv[0];
      inPlane[o + 1] = f[1] - fnv[1];
      inPlane[o + 2] = f[2] - fnv[2];
      for (const sh of sg.strips) {
        const sn = lat.strips[sh.strip]!.normal;
        stripN[sh.strip]![kl]! += sh.w * fn * dot(n, sn);
        if (sg.kind === 'bound') stripNb[sh.strip]![kl]! += fn * dot(n, sn);
      }
    }
    if (sg.kind === 'edge') {
      edges.push({ E: inPlane, B: velMatrix(r), strip: sg.strips[0]!.strip, normal: n, at: r });
    } else {
      for (const sh of sg.strips) {
        const S = stripS[sh.strip]!;
        for (let o = 0; o < 108; o++) S[o]! += sh.w * inPlane[o]!;
      }
    }
  }

  // where each strip's suction acts: the centroid of its in-plane forces at a reference state
  const ref: State6 = [Math.cos(10 * deg), 0, Math.sin(10 * deg), 0, 0, 0];
  const sf = segmentForces(lat, ref, rho);
  const cen = lat.strips.map(() => ({ w: 0, x: 0, y: 0, z: 0 }));
  lat.segs.forEach((sg, i) => {
    if (sg.kind === 'edge') return;
    const f = sf[i]!.f;
    const fn = dot(f, sg.normal);
    const ip = norm(sub(f, [fn * sg.normal[0], fn * sg.normal[1], fn * sg.normal[2]]));
    for (const sh of sg.strips) {
      const c = cen[sh.strip]!;
      const w = ip * sh.w;
      c.w += w;
      c.x += w * sg.mid[0];
      c.y += w * sg.mid[1];
      c.z += w * sg.mid[2];
    }
  });
  const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const strips: StripTerm[] = lat.strips.map((st, i) => {
    const c = cen[i]!;
    const at: V3 = c.w > 0 ? [c.x / c.w, c.y / c.w, c.z / c.w] : st.leMid;
    const weight = smooth((st.sweep - params.vortexSweep0) / (params.vortexSweep1 - params.vortexSweep0));
    return { strip: i, B: velMatrix(at), S: stripS[i]!, N: stripN[i]!, Nb: stripNb[i]!, normal: st.normal, at, weight };
  });

  // friction terms (one per strip) and post-stall terms (one per panel)
  const wingSurf = input.surfaces.findIndex((s) => s.kind === 'wing');
  const aspectOf = (surface: number): number => {
    if (surface === wingSurf) return (input.bRef * input.bRef) / input.sRef;
    const ps = lat.panels.filter((p) => p.surface === surface);
    const area = ps.reduce((a, p) => a + p.area, 0);
    const g = input.surfaces[surface]!.nodes;
    const h = norm(sub(g[g.length - 1]![0]!, g[0]![0]!));
    return Math.max((h * h) / Math.max(area, 1e-12), 0.05);
  };
  const visc: ViscTerm[] = lat.strips.map((st) => {
    let a = 0;
    const at: V3 = [0, 0, 0];
    for (const p of st.panels) {
      const pn = lat.panels[p]!;
      a += pn.area;
      for (let k = 0; k < 3; k++) at[k]! += pn.area * pn.centre[k]!;
    }
    const ctr: V3 = [at[0] / a, at[1] / a, at[2] / a];
    return { B: velMatrix(ctr), normal: st.normal, at: ctr, area: a, chord: st.chord };
  });
  const post: PostTerm[] = lat.panels.map((pn) => ({
    B: velMatrix(pn.centre),
    normal: pn.normal,
    at: pn.centre,
    area: pn.area,
    cn: cn90(aspectOf(pn.surface)),
    wing: pn.surface === wingSurf,
  }));

  // stall angle: section stall of unswept edges, vortex breakdown of swept ones
  const probe = 4 * deg;
  const sP: State6 = [Math.cos(probe), 0, Math.sin(probe), 0, 0, 0];
  let maxSlope = 0;
  let suction = 0;
  let vortexSuction = 0;
  const qdyn = 0.5 * rho; // unit speed
  strips.forEach((st) => {
    const s = lat.strips[st.strip]!;
    if (s.surface !== wingSurf) return;
    const n = Math.abs(qs(st.N, sP));
    const cl = n / (qdyn * s.area);
    const S = norm(qv(st.S, sP));
    suction += S;
    vortexSuction += S * st.weight;
    if (st.weight < 0.5) maxSlope = Math.max(maxSlope, cl / Math.sin(probe));
  });
  const vortexShare = suction > 0 ? vortexSuction / suction : 0;
  const alphaSectionStall = maxSlope > 0 ? Math.asin(Math.min(params.clMax / maxSlope, 1)) : 90 * deg;
  const sweepAvg = (() => {
    let w = 0;
    let acc = 0;
    strips.forEach((st) => {
      const s = lat.strips[st.strip]!;
      if (s.surface !== wingSurf || st.weight <= 0) return;
      const S = norm(qv(st.S, sP)) * st.weight;
      w += S;
      acc += S * s.sweep;
    });
    return w > 0 ? acc / w : 0;
  })();
  const [[l0, a0], [l1, a1]] = params.breakdown as [[number, number], [number, number]];
  const alphaBreakdown = a0 + ((a1 - a0) * (sweepAvg - l0)) / (l1 - l0);
  const alpha0 =
    vortexShare > 0 ? vortexShare * alphaBreakdown + (1 - vortexShare) * alphaSectionStall : alphaSectionStall;

  return {
    lattice: lat,
    atm,
    params,
    sRef: input.sRef,
    cRef: input.cRef,
    bRef: input.bRef,
    alpha0,
    width: params.stallWidth + (params.breakdownWidth - params.stallWidth) * vortexShare,
    alphaSectionStall,
    alphaBreakdown,
    vortexShare,
    qFn,
    qMn,
    strips,
    edges,
    visc,
    post,
    postShift: 0.2 * input.cRef,
  };
}

/**
 * The stall switch: 1 when attached, 0 when separated. Li et al. (2022) blend with a
 * tanh; this uses a smoothstep of the same shape but with compact support, so the
 * flow is exactly attached in the linear range and exactly separated well past the stall.
 */
export function attachedFraction(m: AeroModel, alpha: number): number {
  const a = Math.abs(alpha);
  if (a >= Math.PI / 2) return 0;
  const x = (a - (m.alpha0 - m.width)) / (2 * m.width);
  if (x <= 0) return 1;
  if (x >= 1) return 0;
  return 1 - x * x * (3 - 2 * x);
}

export function evaluate(m: AeroModel, s: State6): AeroResult {
  const rho = m.atm.rho;
  const speed = Math.hypot(s[0], s[1], s[2]);
  const alpha = Math.atan2(s[2], s[0]);
  const beta = speed > 0 ? Math.asin(Math.max(-1, Math.min(1, s[1] / speed))) : 0;
  const f = attachedFraction(m, alpha);

  const F: V3 = [0, 0, 0];
  const M: V3 = [0, 0, 0];
  const potential: V3 = [0, 0, 0];
  const vortex: V3 = [0, 0, 0];
  const friction: V3 = [0, 0, 0];
  const postF: V3 = [0, 0, 0];
  const addAt = (acc: V3, force: V3, at: V3 | null, scale: number) => {
    acc[0] += force[0] * scale;
    acc[1] += force[1] * scale;
    acc[2] += force[2] * scale;
    F[0] += force[0] * scale;
    F[1] += force[1] * scale;
    F[2] += force[2] * scale;
    if (at) {
      const mm = cross(at, force);
      M[0] += mm[0] * scale;
      M[1] += mm[1] * scale;
      M[2] += mm[2] * scale;
    }
  };

  if (f > 1e-6) {
    const fn = qv(m.qFn, s);
    addAt(potential, fn, null, f);
    const mn = qv(m.qMn, s);
    M[0] += mn[0] * f;
    M[1] += mn[1] * f;
    M[2] += mn[2] * f;
    for (const st of m.strips) {
      if (st.weight <= 0) continue;
      const S = norm(qv(st.S, s));
      if (S === 0) continue;
      // the vortex adds to the side the strip is loaded towards (the bound vortices' normal force),
      // switched smoothly so a strip whose load passes through zero does not flip its vortex abruptly
      const nb = qs(st.Nb, s);
      const mag = S * st.weight * (nb / Math.sqrt(nb * nb + 0.01 * S * S));
      addAt(vortex, [st.normal[0] * mag, st.normal[1] * mag, st.normal[2] * mag], st.at, f);
    }
    for (const e of m.edges) {
      const E = norm(qv(e.E, s));
      if (E === 0) continue;
      const nb = qs(m.strips[e.strip]!.Nb, s);
      const mag = E * (nb / Math.sqrt(nb * nb + 0.01 * E * E));
      addAt(vortex, [e.normal[0] * mag, e.normal[1] * mag, e.normal[2] * mag], e.at, f);
    }
  }

  // skin friction on both faces, along the in-plane relative flow
  for (const v of m.visc) {
    const V = lin3(v.B, s);
    const vn = dot(V, v.normal);
    const ip: V3 = [V[0] - vn * v.normal[0], V[1] - vn * v.normal[1], V[2] - vn * v.normal[2]];
    const sp = norm(ip);
    if (sp < 1e-9) continue;
    const re = Math.max((sp * v.chord) / m.atm.nu, m.params.reMin);
    const cf = 1.328 / Math.sqrt(re);
    const k = 0.5 * rho * 2 * v.area * cf * sp;
    addAt(friction, [k * ip[0], k * ip[1], k * ip[2]], v.at, 1);
  }

  // separated flow: flat-plate normal force on every panel
  if (f < 1 - 1e-6) {
    const wingPost: V3 = [0, 0, 0];
    for (const p of m.post) {
      const V = lin3(p.B, s);
      const vn = dot(V, p.normal);
      const k = 0.5 * rho * p.cn * p.area * norm(V) * vn;
      const fv: V3 = [k * p.normal[0], k * p.normal[1], k * p.normal[2]];
      addAt(postF, fv, p.at, 1 - f);
      if (p.wing) {
        wingPost[0] += fv[0];
        wingPost[1] += fv[1];
        wingPost[2] += fv[2];
      }
    }
    // the centre of pressure lies ahead of the area centroid just past the stall (Li et al. 2022)
    const a = Math.abs(alpha);
    const shift = m.postShift * Math.max(0, 1 - a / (Math.PI / 2)) * (Math.cos(alpha) >= 0 ? 1 : -1);
    const mm = cross([shift, 0, 0], wingPost);
    M[0] += mm[0] * (1 - f);
    M[1] += mm[1] * (1 - f);
    M[2] += mm[2] * (1 - f);
  }
  return { force: F, moment: M, alpha, beta, attached: f, parts: { potential, vortex, friction, post: postF } };
}

/** Lift, drag and pitching-moment coefficients in symmetric flight at angle of attack alpha. */
export function coefficients(
  m: AeroModel,
  alpha: number,
  speed = 5,
): { CL: number; CD: number; Cm: number; f: number } {
  const s: State6 = [speed * Math.cos(alpha), 0, speed * Math.sin(alpha), 0, 0, 0];
  const r = evaluate(m, s);
  const q = 0.5 * m.atm.rho * speed * speed * m.sRef;
  // wind axes: drag along the air's direction relative to the plane (-V), lift perpendicular, up
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);
  const D = -(r.force[0] * ca + r.force[2] * sa);
  const L = r.force[0] * sa - r.force[2] * ca;
  return { CL: L / q, CD: D / q, Cm: r.moment[1] / (q * m.cRef), f: r.attached };
}
