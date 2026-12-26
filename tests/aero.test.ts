import { describe, expect, it } from 'vitest';
import { buildLattice, inducedAt } from '../src/aero/lattice';
import { totalKJ, ringGamma } from '../src/aero/kj';
import { buildAeroModel, coefficients, evaluate, cn90, attachedFraction } from '../src/aero/model';
import { addedMass } from '../src/aero/addedMass';
import { flatWing } from '../src/validation/checks';
import { buildPlane } from '../src/plane';
import { defaultParams } from '../src/fold/designs';
import type { State6 } from '../src/aero/kj';

const deg = Math.PI / 180;
const rect = (span: number, chord: number, ns = 24, nc = 8) =>
  flatWing(
    span,
    () => chord / 4,
    () => -0.75 * chord,
    ns,
    nc,
  );
const st = (V: number, a: number): State6 => [V * Math.cos(a), 0, V * Math.sin(a), 0, 0, 0];

describe('vortex lattice', () => {
  it('converges to the lifting-surface lift slope of a rectangular wing', () => {
    // aspect ratio 2: lifting-surface theory gives about 2.47 per radian (Helmbold's estimate 2.60)
    const lat = buildLattice([rect(2, 1, 50, 20)]);
    const a = 2 * deg;
    const { force } = totalKJ(lat, st(1, a), 1);
    const CL = (-force[2] * Math.cos(a) + force[0] * Math.sin(a)) / (0.5 * 2);
    expect(CL / a).toBeGreaterThan(2.45);
    expect(CL / a).toBeLessThan(2.56);
  });
  it('is symmetric and satisfies the boundary condition', () => {
    const lat = buildLattice([rect(1, 0.2, 16, 6)]);
    const s = st(5, 5 * deg);
    const g = ringGamma(lat, s);
    const n = lat.panels.length;
    for (let i = 0; i < n / 2; i++) {
      const p = lat.panels[i]!;
      const q = lat.panels.find((x) => x.j === p.j && x.i === 15 - p.i)!;
      expect(g[i]).toBeCloseTo(g[lat.panels.indexOf(q)]!, 10);
    }
    // no flow through a collocation point
    const p = lat.panels[20]!;
    const v = inducedAt(lat, p.colloc, g);
    const rel = [-s[0], 0, -s[2]];
    expect(Math.abs((v[0] + rel[0]!) * p.normal[0] + (v[2] + rel[2]!) * p.normal[2])).toBeLessThan(1e-9);
  });
});

describe('aerodynamic model', () => {
  const c = 0.0889;
  const m3 = buildAeroModel({ surfaces: [rect(3 * c, c)], sRef: 3 * c * c, bRef: 3 * c, cRef: c });
  it('loses leading-edge suction: drag is close to CL tan(alpha) plus friction', () => {
    const k = coefficients(m3, 6 * deg, 15);
    const k0 = coefficients(m3, 0, 15);
    expect(k.CD - k0.CD).toBeCloseTo(k.CL * Math.tan(6 * deg), 2);
  });
  it('adds side-edge vortex lift on a rectangular plate', () => {
    const r = evaluate(m3, st(10, 8 * deg));
    expect(-r.parts.vortex[2]).toBeGreaterThan(0); // upward
  });
  it('stalls and becomes a flat plate at 90°', () => {
    expect(attachedFraction(m3, 0)).toBe(1);
    expect(attachedFraction(m3, 40 * deg)).toBe(0);
    expect(attachedFraction(m3, 100 * deg)).toBe(0);
    const k = coefficients(m3, 90 * deg, 10);
    expect(k.CD).toBeCloseTo(cn90(3), 1);
    expect(Math.abs(k.CL)).toBeLessThan(0.02);
  });
  it('uses Hoerner normal-force coefficients', () => {
    expect(cn90(0.5)).toBe(1.17);
    expect(cn90(5)).toBeCloseTo(1.2, 12);
    expect(cn90(15)).toBeCloseTo(1.395, 12);
    expect(cn90(5000)).toBe(1.98);
  });
  it('gives the dart vortex-dominated lift and a 30° stall', () => {
    const pl = buildPlane({ ...defaultParams('dart'), elevatorAngle: 0 });
    expect(pl.aero.vortexShare).toBeCloseTo(1, 6);
    expect(pl.aero.alpha0 / deg).toBeCloseTo(30, 0);
    // potential flow is symmetric: no side force, roll or yaw in straight flight
    const r = evaluate(pl.aero, st(5, 5 * deg));
    expect(Math.abs(r.force[1])).toBeLessThan(1e-5);
    expect(Math.abs(r.moment[0])).toBeLessThan(1e-7);
  });
  it('gives a conventional wing and fin a stable weathercock', () => {
    const fin = {
      kind: 'keel' as const,
      nodes: Array.from({ length: 7 }, (_, i) =>
        Array.from({ length: 7 }, (_, j): [number, number, number] => [-0.6 - (0.15 * j) / 6, 0, (-0.2 * i) / 6]),
      ),
      freeFirst: false,
      freeLast: true,
    };
    const m = buildAeroModel({ surfaces: [rect(1.2, 0.2, 20, 6), fin], sRef: 0.24, bRef: 1.2, cRef: 0.2 });
    const V = 10;
    const a = 4 * deg;
    const rp = evaluate(m, [V * Math.cos(a), 0.1, V * Math.sin(a), 0, 0, 0]);
    const rm = evaluate(m, [V * Math.cos(a), -0.1, V * Math.sin(a), 0, 0, 0]);
    expect(rp.force[1] - rm.force[1]).toBeLessThan(0); // side force opposes sideslip
    expect(rp.moment[2] - rm.moment[2]).toBeGreaterThan(0); // nose turns into the wind
  });
});

describe('added mass', () => {
  it('matches the exact disc and is symmetric positive', () => {
    const disc = (nr: number, nt: number) => ({
      kind: 'wing' as const,
      nodes: Array.from({ length: nt + 1 }, (_, i) =>
        Array.from({ length: nr + 1 }, (_, j): [number, number, number] => {
          const r = Math.sin((Math.PI / 2) * (j / nr));
          const th = (2 * Math.PI * i) / nt;
          return [r * Math.cos(th), r * Math.sin(th), 0];
        }),
      ),
      freeFirst: false,
      freeLast: false,
    });
    const a = addedMass([disc(10, 30)], 1);
    const b = addedMass([disc(20, 60)], 1);
    expect(2 * b[14]! - a[14]!).toBeCloseTo(8 / 3, 1);
    // rotation about a diameter: 16/45
    expect(2 * b[21]! - a[21]!).toBeCloseTo(16 / 45, 1);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) expect(b[i * 6 + j]).toBeCloseTo(b[j * 6 + i]!, 12);
    expect(b[0]).toBeCloseTo(0, 9); // nothing in-plane
  });
});
