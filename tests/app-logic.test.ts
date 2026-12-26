import { describe, expect, it } from 'vitest';
import { analyse, bestElevator, neutralPoint } from '../src/compute';
import { defaultParams, buildDesign } from '../src/fold/designs';
import { DEFAULT_LAUNCH } from '../src/flight/simulate';
import { verdict, modeWarning } from '../src/explain';
import { sheetSvg, stepSvg, guideHtml } from '../src/guide/diagram';
import { assemble } from '../src/fold/assemble';
import { buildPlane } from '../src/plane';
import { runChecks } from '../src/validation/checks';

describe('analysis', () => {
  it('analyses a design end to end and explains it', () => {
    const a = analyse(defaultParams('nakamura'), DEFAULT_LAUNCH);
    expect(a.glide).not.toBeNull();
    expect(a.modes).not.toBeNull();
    expect(a.flight.distance).toBeGreaterThan(5);
    expect(a.npFromNose).toBeGreaterThan(a.cgFromNose);
    expect(a.polar.length).toBeGreaterThan(50);
    const v = verdict(a);
    expect(v.headline).toMatch(/m in/);
    expect(v.points.length).toBeGreaterThan(1);
    // serialisable for the worker
    expect(() => JSON.stringify(a)).not.toThrow();
  });
  it('says why a plane without a glide fails', () => {
    const a = analyse({ ...defaultParams('arrow'), noseWeight: 0, elevatorAngle: 0 }, DEFAULT_LAUNCH);
    const v = verdict(a);
    expect(['warn', 'bad']).toContain(v.tone);
    const dive = analyse({ ...defaultParams('dart'), elevatorAngle: 0, noseWeight: 3 }, DEFAULT_LAUNCH);
    expect(verdict(dive).points.join(' ')).toMatch(/dives|elevator/);
  });
  it('words every unstable mode', () => {
    for (const name of ['spiral', 'Dutch roll', 'phugoid', 'short period', 'roll'] as const)
      expect(
        modeWarning({ name, eig: { re: 1, im: 0 }, period: 0, halfOrDouble: 0.7, stable: false, damping: 0 }),
      ).toMatch(/0\.7 s/);
  });
  it('finds the best elevator angle', () => {
    const r = bestElevator(defaultParams('dart'));
    expect(r).not.toBeNull();
    expect(r!.angle).toBeGreaterThan(2);
    expect(r!.glideRatio).toBeGreaterThan(3.5);
  });
  it('puts the neutral point behind the balance point of a stable dart', () => {
    const pl = buildPlane(defaultParams('dart'));
    expect(neutralPoint(pl, 0.1, 5)).toBeGreaterThan(pl.cgFromNose);
  });
});

describe('fold guide', () => {
  it('draws the sheet at actual size with every step labelled', () => {
    for (const d of ['dart', 'nakamura', 'arrow'] as const) {
      const des = buildDesign(defaultParams(d, 'Letter'));
      const svg = sheetSvg(des);
      expect(svg).toContain('width="215.9mm"');
      expect(svg).toContain('height="279.4mm"');
      for (const st of des.steps.filter((s) => s.kind !== 'crease')) expect(svg).toContain(`>${st.n}</text>`);
      const html = guideHtml(des, assemble(des));
      expect((html.match(/class="step"/g) ?? []).length).toBe(des.steps.length);
      expect(stepSvg(des, des.steps[1]!, des.steps[0]!)).toContain('marker-end');
    }
  });
  it('marks the elevator slits as cuts', () => {
    expect(sheetSvg(buildDesign(defaultParams('dart')))).toContain('stroke="#b91c1c"');
  });
});

describe('validation against measurements', () => {
  const checks = runChecks();
  const byId = new Map(checks.map((c) => [c.id, c]));
  it.each([
    'ng-span',
    'ng-area',
    'ng-mass',
    'ng-alpha',
    'ng-ld',
    'li-dive',
    'li-window',
    'pm-e-3',
    'pm-e-6',
    'an-ac',
    'an-clmax',
    'th-ell',
    'th-slender',
    'th-kv',
    'th-disc',
  ])('%s agrees', (id) => {
    expect(byId.get(id)?.pass).toBe(true);
  });
  it('keeps its calibration points where they were set', () => {
    expect(byId.get('ng-stall')!.value).toBeCloseTo(30, 0);
    expect(byId.get('an-stall')!.value).toBeCloseTo(10, 0);
  });
  it('reports the known differences honestly', () => {
    expect(byId.get('li-g')!.pass).toBe(false);
    expect(byId.get('li-nose')!.pass).toBe(false);
    expect(byId.get('an-cd')!.pass).toBe(false);
  });
});
