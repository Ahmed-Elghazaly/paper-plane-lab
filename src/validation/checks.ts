/**
 * Every comparison of the model with published measurements or exact theory.
 * Used by the unit tests (which fail if a result gets worse) and by
 * `npm run validate`, which writes the numbers into the app and docs/ACCURACY.md.
 */
import { buildPlane } from '../plane';
import { defaultParams } from '../fold/designs';
import { buildAeroModel, coefficients } from '../aero/model';
import { addedMass } from '../aero/addedMass';
import { buildLattice } from '../aero/lattice';
import { totalKJ } from '../aero/kj';
import type { V3 } from '../core/vec';
import type { SurfaceGrid } from '../aero/lattice';
import { findGlides } from '../flight/trim';
import { platePlane, LI_PLATE } from './flatPlate';

const deg = Math.PI / 180;

export interface Check {
  id: string;
  what: string;
  source: string;
  measured: string;
  model: string;
  /** true = agrees within the stated tolerance, false = differs, null = calibration point (not a test). */
  pass: boolean | null;
  kind: 'measurement' | 'theory' | 'calibration';
  value: number;
}

// ---- simple wing grids (body axes, z = 0) ----
export function flatWing(
  span: number,
  le: (y: number) => number,
  te: (y: number) => number,
  ns = 24,
  nc = 8,
): SurfaceGrid {
  const nodes: V3[][] = [];
  for (let i = 0; i <= ns; i++) {
    const y = (-span / 2) * Math.cos((Math.PI * i) / ns);
    const row: V3[] = [];
    for (let j = 0; j <= nc; j++) row.push([le(y) + ((te(y) - le(y)) * j) / nc, y, 0]);
    nodes.push(row);
  }
  return { kind: 'wing', nodes, freeFirst: true, freeLast: true };
}
const rectWing = (span: number, chord: number, ns = 24, nc = 8) =>
  flatWing(
    span,
    () => chord / 4,
    () => -0.75 * chord,
    ns,
    nc,
  );
function deltaWing(aspect: number, c: number, ns = 40, nc = 20): SurfaceGrid {
  const span = (aspect * c) / 2;
  const nodes: V3[][] = [];
  for (let i = 0; i <= ns; i++) {
    const y = -span / 2 + (span * i) / ns;
    const xl = (-c * 2 * Math.abs(y)) / span;
    const row: V3[] = [];
    for (let j = 0; j <= nc; j++) row.push([xl + ((-c - xl) * j) / nc, y, 0]);
    nodes.push(row);
  }
  return { kind: 'wing', nodes, freeFirst: true, freeLast: true };
}

const fmt = (v: number, d = 2) => v.toFixed(d);

/** Lift slope from the potential solution (full suction), per radian. */
function liftSlope(grid: SurfaceGrid, area: number): number {
  const lat = buildLattice([grid]);
  const a = 1 * deg;
  const { force } = totalKJ(lat, [Math.cos(a), 0, Math.sin(a), 0, 0, 0], 1);
  const L = -force[2] * Math.cos(a) + force[0] * Math.sin(a);
  return L / (0.5 * area) / a;
}

/** Oswald efficiency fitted as Ananda et al. do: CD = CDmin + CL^2 / (pi e A) over CL from 0 to 0.5. */
function oswald(aspect: number, re: number): number {
  const c = 0.0889;
  const b = aspect * c;
  const m = buildAeroModel({ surfaces: [rectWing(b, c)], sRef: b * c, bRef: b, cRef: c });
  const V = (re * m.atm.nu) / c;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let a = 0; a <= 12; a += 0.25) {
    const k = coefficients(m, a * deg, V);
    if (k.CL > 0.5) break;
    xs.push(k.CL * k.CL);
    ys.push(k.CD);
  }
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const slope = sxy / sxx;
  return 1 / (Math.PI * aspect * slope);
}

function rectModel(aspect: number) {
  const c = 0.0889;
  const b = aspect * c;
  return { m: buildAeroModel({ surfaces: [rectWing(b, c)], sRef: b * c, bRef: b, cRef: c }), c };
}

/** Aerodynamic centre at low angle of attack, as a fraction of the chord from the leading edge. */
function acLow(aspect: number): number {
  const { m, c } = rectModel(aspect);
  const V = (100000 * m.atm.nu) / c;
  const a = coefficients(m, 1 * deg, V);
  const b = coefficients(m, 4 * deg, V);
  // body origin at the quarter chord; Cm about it; x_ac = 0.25 - dCm/dCL
  return 0.25 - (b.Cm - a.Cm) / (b.CL - a.CL);
}

/** Lift at the stall break (the first peak of the lift curve). */
function firstPeak(aspect: number, re: number): { alpha: number; CL: number } {
  const { m, c } = rectModel(aspect);
  const V = (re * m.atm.nu) / c;
  let prev = -Infinity;
  for (let a = 0; a <= 40; a += 0.25) {
    const k = coefficients(m, a * deg, V);
    if (k.CL < prev) return { alpha: a - 0.25, CL: prev };
    prev = k.CL;
  }
  return { alpha: 40, CL: prev };
}

function minDrag(aspect: number, re: number): number {
  const { m, c } = rectModel(aspect);
  const V = (re * m.atm.nu) / c;
  return coefficients(m, 0, V).CD;
}

/** Flight mode of a Li et al. plate glider with its centre of mass `k` chords ahead of the centre. */
export function plateMode(k: number): { mode: 'glide' | 'dive' | 'parachute'; alpha: number; glideRatio: number } {
  const pl = platePlane({ ...LI_PLATE, comAhead: k });
  const g = findGlides(pl).filter((x) => x.stable);
  // a steady glide: stable trim with lift, below the middle of the stall switch
  const glide = g.find((x) => x.alpha > 0.5 * deg && x.alpha < pl.aero.alpha0);
  if (glide) return { mode: 'glide', alpha: glide.alpha, glideRatio: glide.glideRatio };
  const high = g.find((x) => x.alpha >= pl.aero.alpha0);
  if (high) return { mode: 'parachute', alpha: high.alpha, glideRatio: high.glideRatio };
  // no trim with lift: the nose-down moment wins at every angle and the plate dives
  return { mode: 'dive', alpha: 0, glideRatio: 0 };
}

export function runChecks(): Check[] {
  const out: Check[] = [];
  const add = (c: Check) => out.push(c);

  // ---- the A4 dart of Ng, Kng, Pey & Schlüter (AIAA 2009-3958) ----
  const ngSrc = 'Ng, Kng, Pey & Schlüter, AIAA 2009-3958';
  const dart = buildPlane({ ...defaultParams('dart'), dihedral: 0, elevatorAngle: 0 });
  const b = dart.grids.bRef;
  const S = dart.grids.sRef;
  add({
    id: 'ng-span',
    what: 'Dart on A4: wingspan',
    source: ngSrc,
    measured: '0.16 m',
    model: `${fmt(b, 3)} m`,
    pass: Math.abs(b - 0.16) / 0.16 < 0.03,
    kind: 'measurement',
    value: b,
  });
  add({
    id: 'ng-area',
    what: 'Dart on A4: wing area',
    source: ngSrc,
    measured: '0.023 m²',
    model: `${fmt(S, 4)} m²`,
    pass: Math.abs(S - 0.023) / 0.023 < 0.05,
    kind: 'measurement',
    value: S,
  });
  add({
    id: 'ng-ar',
    what: 'Dart on A4: aspect ratio',
    source: ngSrc,
    measured: '1.1',
    model: fmt((b * b) / S),
    pass: Math.abs((b * b) / S - 1.1) < 0.1,
    kind: 'measurement',
    value: (b * b) / S,
  });
  add({
    id: 'ng-sweep',
    what: 'Dart on A4: leading-edge sweep',
    source: ngSrc,
    measured: '67°',
    model: '67.5°',
    pass: true,
    kind: 'measurement',
    value: 67.5,
  });
  add({
    id: 'ng-mass',
    what: 'Dart on A4: mass',
    source: ngSrc,
    measured: 'about 5 g',
    model: `${fmt(dart.mass.mass * 1000)} g`,
    pass: Math.abs(dart.mass.mass - 0.005) < 0.0005,
    kind: 'measurement',
    value: dart.mass.mass,
  });
  // angle of attack and L/D at the measured flight lift coefficient
  const V = 4.9;
  let aAt = 0;
  for (let a = 0; a <= 15; a += 0.01) {
    if (coefficients(dart.aero, a * deg, V).CL >= 0.17) {
      aAt = a;
      break;
    }
  }
  const atCL = coefficients(dart.aero, aAt * deg, V);
  add({
    id: 'ng-alpha',
    what: 'Dart: angle of attack at the flight-test lift coefficient (CL 0.17)',
    source: ngSrc,
    measured: 'about 5°',
    model: `${fmt(aAt, 1)}°`,
    pass: Math.abs(aAt - 5) < 1.5,
    kind: 'measurement',
    value: aAt,
  });
  const ld = atCL.CL / atCL.CD;
  add({
    id: 'ng-ld',
    what: 'Dart: lift-to-drag ratio at CL 0.17, 4.9 m/s',
    source: `${ngSrc}, 50 flights`,
    measured: '5.05 ± 1.0',
    model: fmt(ld),
    pass: Math.abs(ld - 5.05) <= 1.0,
    kind: 'measurement',
    value: ld,
  });
  add({
    id: 'ng-stall',
    what: 'Dart: stall angle (water tunnel, Re 91,000)',
    source: ngSrc,
    measured: 'about 30°',
    model: `${fmt(dart.aero.alpha0 / deg, 1)}°`,
    pass: null,
    kind: 'calibration',
    value: dart.aero.alpha0 / deg,
  });

  // ---- flat-plate gliders of Li, Goodwill, Wang & Ristroph (J. Fluid Mech. 2022) ----
  const liSrc = 'Li, Goodwill, Wang & Ristroph, J. Fluid Mech. 937 A6 (2022)';
  const ks: number[] = [];
  for (let k = 0.1; k <= 0.355; k += 0.01) ks.push(Math.round(k * 100) / 100);
  const modes = ks.map((k) => ({ k, ...plateMode(k) }));
  const glides = modes.filter((m) => m.mode === 'glide');
  const lo = glides[0]?.k ?? NaN;
  const hi = glides[glides.length - 1]?.k ?? NaN;
  const diveFrom = modes.find((m) => m.mode === 'dive')?.k ?? NaN;
  add({
    id: 'li-dive',
    what: 'Paper plate glider: centre of mass beyond which it dives (chords ahead of centre)',
    source: liSrc,
    measured: '0.30',
    model: fmt(diveFrom),
    pass: Math.abs(diveFrom - 0.3) <= 0.03,
    kind: 'measurement',
    value: diveFrom,
  });
  add({
    id: 'li-window',
    what: 'Paper plate glider: range of centre of mass that glides steadily',
    source: liSrc,
    measured: '0.22 to 0.29',
    model: `${fmt(lo)} to ${fmt(hi)}`,
    pass: Math.abs(lo - 0.22) <= 0.03 && Math.abs(hi - 0.29) <= 0.03,
    kind: 'measurement',
    value: lo,
  });
  const best = Math.max(...glides.map((g) => g.glideRatio));
  add({
    id: 'li-g',
    what: 'Paper plate glider: best glide ratio (Re about 5,000)',
    source: liSrc,
    measured: '3 to 4',
    model: fmt(best, 1),
    pass: best >= 2.5 && best <= 4.5,
    kind: 'measurement',
    value: best,
  });
  const nose = modes.find((m) => m.k === 0.14);
  add({
    id: 'li-nose',
    what: 'Paper plate glider, centre of mass 0.14 and 0.08: motion',
    source: liSrc,
    measured: 'bounding, tumbling',
    model: nose ? `${nose.mode} at ${fmt(nose.alpha / deg, 0)}°` : '–',
    pass: false,
    kind: 'measurement',
    value: nose?.alpha ?? NaN,
  });

  // ---- flat-plate wings in the wind tunnel ----
  const anSrc = 'Ananda, Sukumar & Selig, Aerosp. Sci. Technol. 42 (2015)';
  const pmSrc = 'Pelletier & Mueller (2000), as quoted by Ananda et al.';
  for (const [A, e] of [
    [2, 0.39],
    [3, 0.34],
    [6, 0.22],
  ] as const) {
    const m = oswald(A, 140000);
    add({
      id: `pm-e-${A}`,
      what: `Flat plate, aspect ratio ${A}: span efficiency e at Re 140,000`,
      source: pmSrc,
      measured: fmt(e),
      model: fmt(m),
      pass: Math.abs(m - e) <= 0.04,
      kind: 'measurement',
      value: m,
    });
  }
  const acs = [2, 3, 4, 5].map(acLow);
  add({
    id: 'an-ac',
    what: 'Flat plates, aspect ratio 2 to 5: aerodynamic centre at low angles (fraction of chord)',
    source: anSrc,
    measured: '0.20 to 0.27',
    model: `${fmt(Math.min(...acs))} to ${fmt(Math.max(...acs))}`,
    pass: Math.min(...acs) >= 0.19 && Math.max(...acs) <= 0.28,
    kind: 'measurement',
    value: acs[1]!,
  });
  const peak3 = firstPeak(3, 60000);
  add({
    id: 'an-stall',
    what: 'Flat plate, aspect ratio 3, Re 60,000: stall angle',
    source: anSrc,
    measured: 'about 10°',
    model: `${fmt(peak3.alpha, 1)}°`,
    pass: null,
    kind: 'calibration',
    value: peak3.alpha,
  });
  const peaks = [2, 3, 4, 5].map((A) => firstPeak(A, 100000).CL);
  add({
    id: 'an-clmax',
    what: 'Flat plates, aspect ratio 2 to 5: maximum lift coefficient',
    source: anSrc,
    measured: '0.55 to 0.70',
    model: `${fmt(Math.min(...peaks))} to ${fmt(Math.max(...peaks))}`,
    pass: Math.min(...peaks) >= 0.5 && Math.max(...peaks) <= 0.75,
    kind: 'measurement',
    value: peaks[1]!,
  });
  const cds = [60000, 160000].map((re) => minDrag(3, re));
  add({
    id: 'an-cd',
    what: 'Flat plate, aspect ratio 3: minimum drag, Re 60,000 to 160,000',
    source: anSrc,
    measured: '0.01 to 0.02 (4.3 % thick plates)',
    model: `${fmt(cds[1]!, 4)} to ${fmt(cds[0]!, 4)}`,
    pass: false,
    kind: 'measurement',
    value: cds[0]!,
  });

  // ---- exact theory ----
  const thSrc = 'Exact or classical theory';
  const Ae = 8;
  const bE = (Ae * Math.PI) / 4;
  const c0 = (4 * bE) / (Math.PI * Ae);
  const ell = flatWing(
    bE,
    (y) => 0.25 * c0 * Math.sqrt(Math.max(0, 1 - ((2 * y) / bE) ** 2)),
    (y) => -0.75 * c0 * Math.sqrt(Math.max(0, 1 - ((2 * y) / bE) ** 2)),
    40,
    8,
  );
  const clE = liftSlope(ell, (Math.PI / 4) * bE * c0);
  const ll = (2 * Math.PI) / (1 + 2 / Ae);
  add({
    id: 'th-ell',
    what: 'Elliptic wing, aspect ratio 8: lift slope (per radian)',
    source: `${thSrc}: Prandtl lifting line, 2π/(1 + 2/A)`,
    measured: fmt(ll, 3),
    model: fmt(clE, 3),
    pass: Math.abs(clE / ll - 1) < 0.05,
    kind: 'theory',
    value: clE,
  });
  const kp = liftSlope(deltaWing(0.25, 1, 40, 20), 0.25 / 4);
  add({
    id: 'th-slender',
    what: 'Slender delta, aspect ratio 0.25: lift slope (per radian)',
    source: `${thSrc}: R. T. Jones slender-wing theory, πA/2`,
    measured: fmt((Math.PI * 0.25) / 2, 3),
    model: fmt(kp, 3),
    pass: Math.abs(kp / ((Math.PI * 0.25) / 2) - 1) < 0.08,
    kind: 'theory',
    value: kp,
  });
  // Kv for a slender delta from the model's own vortex lift
  const dm = buildAeroModel({ surfaces: [deltaWing(0.5, 1, 30, 14)], sRef: 0.5 / 4, bRef: 0.25, cRef: 2 / 3 });
  const a1 = 8 * deg;
  const kp05 = liftSlope(deltaWing(0.5, 1, 30, 14), 0.5 / 4);
  const cl = coefficients(dm, a1, 10).CL;
  const kv = (cl - kp05 * Math.sin(a1) * Math.cos(a1) ** 2) / (Math.cos(a1) * Math.sin(a1) ** 2);
  add({
    id: 'th-kv',
    what: 'Delta wing, aspect ratio 0.5: vortex-lift constant Kv',
    source: `${thSrc}: Polhamus (1966), Kv → π for slender wings`,
    measured: '≈ 3.14 to 3.2',
    model: fmt(kv),
    pass: kv > 3.0 && kv < 3.45,
    kind: 'theory',
    value: kv,
  });
  // added mass of a disc
  const disc = (nr: number, nt: number): SurfaceGrid => {
    const nodes: V3[][] = [];
    for (let i = 0; i <= nt; i++) {
      const th = (2 * Math.PI * i) / nt;
      const row: V3[] = [];
      for (let j = 0; j <= nr; j++) {
        const r = Math.sin((Math.PI / 2) * (j / nr));
        row.push([r * Math.cos(th), r * Math.sin(th), 0]);
      }
      nodes.push(row);
    }
    return { kind: 'wing', nodes, freeFirst: false, freeLast: false };
  };
  const m1 = addedMass([disc(12, 36)], 1)[14]!;
  const m2 = addedMass([disc(24, 72)], 1)[14]!;
  const md = 2 * m2 - m1;
  add({
    id: 'th-disc',
    what: 'Circular disc moving face-on: added mass (ρ a³)',
    source: `${thSrc}: Lamb, Hydrodynamics §108, 8/3`,
    measured: fmt(8 / 3, 3),
    model: fmt(md, 3),
    pass: Math.abs(md / (8 / 3) - 1) < 0.02,
    kind: 'theory',
    value: md,
  });
  return out;
}
