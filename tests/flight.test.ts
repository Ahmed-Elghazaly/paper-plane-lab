import { describe, expect, it } from 'vitest';
import { buildPlane } from '../src/plane';
import { defaultParams } from '../src/fold/designs';
import { findGlides, primaryGlide, bestLD } from '../src/flight/trim';
import { analyseModes } from '../src/flight/modes';
import { simulate, DEFAULT_LAUNCH } from '../src/flight/simulate';
import {
  makeDynamics,
  rk4,
  quatFromEuler,
  eulerFromQuat,
  bodyToEarth,
  earthToBody,
  derivative,
  G,
} from '../src/flight/dynamics';

const deg = Math.PI / 180;
const dart = buildPlane(defaultParams('dart'));

describe('rigid-body dynamics', () => {
  it('round-trips Euler angles and rotations', () => {
    const q = quatFromEuler(0.3, -0.2, 1.1);
    const e = eulerFromQuat(q);
    expect(e.phi).toBeCloseTo(0.3, 12);
    expect(e.theta).toBeCloseTo(-0.2, 12);
    expect(e.psi).toBeCloseTo(1.1, 12);
    const v = earthToBody(q, bodyToEarth(q, [1, 2, 3]));
    expect(v[2]).toBeCloseTo(3, 12);
  });
  it('falls freely with g when the air is switched off', () => {
    const dyn = makeDynamics(dart);
    const still = {
      ...dart,
      aero: {
        ...dart.aero,
        qFn: new Float64Array(108),
        qMn: new Float64Array(108),
        strips: [],
        edges: [],
        visc: [],
        post: [],
      },
    };
    const d = derivative({ ...dyn, plane: still }, [0, 0, -1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]).d;
    // added mass makes the paper accelerate more slowly than g, but no slower than with heave added mass alone
    const m = dart.mass.mass;
    expect(d[9]).toBeLessThan(G);
    expect(d[9]).toBeGreaterThan((m * G) / (m + dart.added[14]!) - 1e-9);
    expect(d[7]).toBeCloseTo(0, 9);
  });
  it('stays in its steady glide', () => {
    const g = primaryGlide(dart)!;
    const dyn = makeDynamics(dart);
    let s = [
      0,
      0,
      -10,
      ...quatFromEuler(0, g.theta, 0),
      g.speed * Math.cos(g.alpha),
      0,
      g.speed * Math.sin(g.alpha),
      0,
      0,
      0,
    ];
    for (let i = 0; i < 1000; i++) s = rk4(dyn, s, 0.001);
    expect(Math.hypot(s[7]!, s[9]!)).toBeCloseTo(g.speed, 3);
    expect(Math.atan2(s[9]!, s[7]!)).toBeCloseTo(g.alpha, 4);
    // descent rate equals the sink rate
    const v = bodyToEarth([s[3]!, s[4]!, s[5]!, s[6]!], [s[7]!, s[8]!, s[9]!]);
    expect(v[2]).toBeCloseTo(g.sinkRate, 3);
  });
});

describe('glides and modes', () => {
  it('finds a stable glide for each default design', () => {
    for (const d of ['dart', 'nakamura', 'arrow'] as const) {
      const g = primaryGlide(buildPlane(defaultParams(d)));
      expect(g, d).not.toBeNull();
      expect(g!.glideRatio).toBeGreaterThan(3);
      expect(g!.staticMargin).toBeGreaterThan(0);
    }
  });
  it('dives without up-elevator: a flat dart only balances at zero lift', () => {
    const pl = buildPlane({ ...defaultParams('dart'), elevatorAngle: 0 });
    expect(findGlides(pl).filter((x) => x.stable && x.alpha > 1 * deg)).toEqual([]);
    expect(bestLD(pl).ld).toBeGreaterThan(5);
  });
  it('is unstable in pitch when the balance point is far back', () => {
    const pl = buildPlane({ ...defaultParams('arrow'), noseWeight: 0, elevatorAngle: 0 });
    const lowAlpha = findGlides(pl).filter((x) => x.alpha < 10 * deg);
    expect(lowAlpha.every((x) => !x.stable)).toBe(true);
  });
  it('has the classical modes, and winglets calm the Dutch roll', () => {
    const g = primaryGlide(dart)!;
    const m = analyseModes(dart, g);
    const names = [...m.longitudinal, ...m.lateral].map((x) => x.name).sort();
    expect(names).toEqual(['Dutch roll', 'phugoid', 'roll', 'short period', 'spiral']);
    const ph = m.longitudinal.find((x) => x.name === 'phugoid')!;
    // Lanchester's estimate pi sqrt(2) V / g is a rough guide for a low glide ratio
    expect(ph.period).toBeGreaterThan(0.8 * ((Math.PI * Math.SQRT2 * g.speed) / G));
    expect(ph.period).toBeLessThan(1.5 * ((Math.PI * Math.SQRT2 * g.speed) / G));
    const dr = m.lateral.find((x) => x.name === 'Dutch roll')!;
    const w = buildPlane({ ...defaultParams('dart'), wingletHeight: 0.02 });
    const mw = analyseModes(w, primaryGlide(w)!);
    const drw = mw.lateral.find((x) => x.name === 'Dutch roll');
    expect(drw ? drw.eig.re : -1).toBeLessThan(dr.eig.re);
  });
});

describe('throws', () => {
  it('glides a dart about 7 to 12 m from shoulder height', () => {
    const f = simulate(dart, DEFAULT_LAUNCH);
    expect(f.landed).toBe(true);
    expect(f.outcome).toBe('glide');
    expect(f.distance).toBeGreaterThan(7);
    expect(f.distance).toBeLessThan(12);
    expect(f.samples.at(-1)!.pos[2]).toBeCloseTo(0, 6);
  });
  it('converges with the time step', () => {
    const a = simulate(dart, DEFAULT_LAUNCH, { dt: 0.001 });
    const b = simulate(dart, DEFAULT_LAUNCH, { dt: 0.0005 });
    expect(Math.abs(a.distance - b.distance)).toBeLessThan(0.01);
  });
  it('drifts with the wind and loops when thrown hard upwards', () => {
    const calm = simulate(dart, DEFAULT_LAUNCH);
    const head = simulate(dart, { ...DEFAULT_LAUNCH, headWind: 1 });
    expect(head.distance).toBeLessThan(calm.distance - 0.5);
    const loop = simulate(buildPlane({ ...defaultParams('dart'), elevatorAngle: 25 }), {
      ...DEFAULT_LAUNCH,
      speed: 12,
      angle: 30,
    });
    expect(['loop', 'stall']).toContain(loop.outcome);
    const banked = simulate(dart, { ...DEFAULT_LAUNCH, bank: 25 });
    expect(Math.abs(banked.samples.at(-1)!.pos[1])).toBeGreaterThan(0.05);
  });
});
