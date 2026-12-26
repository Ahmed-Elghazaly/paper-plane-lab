import { describe, expect, it } from 'vitest';
import { applyFold, halfSheet, totalArea, foldedBounds, creasesAcross } from '../src/fold/flatFold';
import { buildDesign, defaultParams, PAPERS, maxOffset, mm, type DesignId } from '../src/fold/designs';
import { assemble, massProperties, regionOf, noseX, noseWeightPoint } from '../src/fold/assemble';
import {
  clipHalfPlane,
  lineThroughPolygon,
  polygonArea,
  reflect,
  reflectionAffine,
  applyAffine,
  invertAffine,
  composeAffine,
} from '../src/core/poly2';

describe('2-D geometry', () => {
  it('reflects and inverts affine maps exactly', () => {
    const line = { a: { x: 0, y: 1 }, b: { x: 2, y: 3 } };
    const m = reflectionAffine(line);
    const p = { x: 0.3, y: -0.7 };
    const r = applyAffine(m, p);
    const r2 = reflect(line, p);
    expect(r.x).toBeCloseTo(r2.x, 12);
    expect(r.y).toBeCloseTo(r2.y, 12);
    const back = applyAffine(invertAffine(m), r);
    expect(back.x).toBeCloseTo(p.x, 12);
    const twice = composeAffine(m, m);
    expect(applyAffine(twice, p).y).toBeCloseTo(p.y, 12);
  });
  it('clips polygons and finds chords', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const half = clipHalfPlane(sq, { a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }, true);
    expect(Math.abs(polygonArea(half))).toBeCloseTo(0.5, 12);
    expect(lineThroughPolygon(sq, { a: { x: -1, y: 0.5 }, b: { x: 2, y: 0.5 } })).toEqual([
      expect.closeTo(1 / 3, 12),
      expect.closeTo(2 / 3, 12),
    ]);
    // a line along an edge does not cross the interior
    expect(lineThroughPolygon(sq, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } })).toBeNull();
  });
});

describe('flat folding', () => {
  it('conserves paper area and records the crease on the front', () => {
    let s = halfSheet(0.21, 0.297);
    const a0 = totalArea(s);
    s = applyFold(s, {
      line: { a: { x: 0, y: 0.192 }, b: { x: 0.105, y: 0.297 } },
      moveLeft: true,
      kind: 'valley',
      step: 1,
    });
    expect(totalArea(s)).toBeCloseTo(a0, 14);
    expect(s.facets).toHaveLength(2);
    expect(s.creases[0]!.kind).toBe('valley');
    // the folded corner now lies inside the half
    const b = foldedBounds(s);
    expect(b.maxY).toBeCloseTo(0.297, 12);
    // folding the flipped layer again gives a mountain on the front for that layer
    s = applyFold(s, {
      line: { a: { x: 0, y: 0.25 }, b: { x: 0.105, y: 0.25 } },
      moveLeft: true,
      kind: 'valley',
      step: 2,
    });
    const kinds = s.creases
      .filter((c) => c.step === 2)
      .map((c) => c.kind)
      .sort();
    expect(kinds).toEqual(['mountain', 'valley']);
    expect(totalArea(s)).toBeCloseTo(a0, 14);
  });
  it('makes creases across layers without moving them', () => {
    const s = halfSheet(0.2, 0.3);
    const c = creasesAcross(s, { a: { x: 0.05, y: 0 }, b: { x: 0.05, y: 1 } }, 'cut', 9, (p) => p.y < 0.01);
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe('cut');
    expect(Math.abs(c[0]!.b.y - c[0]!.a.y)).toBeLessThan(0.012);
  });
});

describe('designs', () => {
  it.each(['dart', 'nakamura', 'arrow'] as DesignId[])('%s folds without losing paper and on every paper size', (d) => {
    for (const paper of ['A4', 'Letter', 'A5'] as const) {
      const des = buildDesign(defaultParams(d, paper));
      const P = PAPERS[paper];
      expect(totalArea(des.flat)).toBeCloseTo((P.width * P.height) / 2, 12);
      expect(des.warnings).toEqual([]);
      const pieces = assemble(des);
      const mp = massProperties(pieces, P.grammage / 1000);
      expect(mp.mass).toBeCloseTo(P.width * P.height * (P.grammage / 1000), 10);
      expect(Math.abs(mp.cg[1])).toBeLessThan(1e-12); // symmetric
      expect(des.steps.map((s) => s.n)).toEqual(des.steps.map((_, i) => i + 1));
    }
  });
  it('gives the classic A4 dart its measured shape (Ng et al. 2009)', () => {
    const des = buildDesign({ ...defaultParams('dart'), dihedral: 0, elevatorAngle: 0 });
    // the wing reaches 80 mm out from a 25 mm fuselage: span 160 mm
    expect(maxOffset(des.flat, des.bends.wingFold) * 2).toBeCloseTo(0.16, 4);
    expect(noseX(des)).toBeCloseTo(0.297, 9);
    // second fold: the slanted edges meet the side 43.5 mm above the bottom (22.5° fold)
    const y2 = 0.297 - 0.105 / Math.tan((22.5 * Math.PI) / 180);
    const c = des.creases.find((x) => x.step === 3)!;
    expect(Math.min(c.a.y, c.b.y)).toBeCloseTo(y2, 9);
  });
  it('folds the Nakamura lock to the dimensions of the published instructions', () => {
    const des = buildDesign(defaultParams('nakamura'));
    // point 1 inch from the bottom: the crease is half way between the top and 25.4 mm
    const c3 = des.creases.filter((x) => x.step === 3);
    expect(c3[0]!.a.y).toBeCloseTo((0.297 + 0.0254) / 2, 9);
    // the nose is the folded edge
    expect(noseX(des)).toBeCloseTo((0.297 + 0.0254) / 2, 9);
    // the lock layers exist
    expect(des.flat.facets.some((f) => f.tags.includes('lock'))).toBe(true);
    expect(des.steps.find((s) => s.title.startsWith('Lock'))).toBeDefined();
  });
  it('warns about impossible choices', () => {
    expect(buildDesign({ ...defaultParams('nakamura'), pointDrop: 0.09 }).warnings.length).toBeGreaterThan(0);
    expect(buildDesign({ ...defaultParams('dart'), wingletHeight: 0.079 }).warnings.length).toBeGreaterThan(0);
    expect(
      buildDesign({ ...defaultParams('dart'), elevatorInner: 0.06, elevatorOuter: 0.061 }).warnings.length,
    ).toBeGreaterThan(0);
    expect(mm(0.0254)).toBe('25 mm');
    expect(mm(0.0065)).toBe('6.5 mm');
  });
  it('bends winglets and elevators the right way', () => {
    const p = { ...defaultParams('dart'), wingletHeight: 0.015, elevatorAngle: 20 };
    const des = buildDesign(p);
    const pieces = assemble(des);
    const zOf = (region: string) => {
      const pts = pieces.filter((x) => x.region === region && x.side === 'right').flatMap((x) => x.pts);
      return Math.max(...pts.map((q) => q[2]));
    };
    const wingTop = zOf('wing');
    expect(zOf('winglet')).toBeGreaterThan(wingTop + 0.01); // winglets stand up
    const elev = pieces.filter((x) => x.region === 'elevator' && x.side === 'right').flatMap((x) => x.pts);
    // the trailing edge of the elevator rises above the hinge
    const te = elev.reduce((a, q) => (q[0] < a[0] ? q : a));
    const hinge = elev.reduce((a, q) => (q[0] > a[0] ? q : a));
    expect(te[2]).toBeGreaterThan(hinge[2]);
    expect(regionOf(des, { x: 0.105 - 0.05, y: 0.005 })).toBe('elevator');
    expect(regionOf(des, { x: 0.104, y: 0.1 })).toBe('keel');
  });
  it('computes exact mass properties of a flat sheet', () => {
    // one 0.2 x 0.1 rectangle in the x-y plane: Izz = m (a^2 + b^2) / 12
    const pts: [number, number, number][] = [
      [0, 0, 0],
      [0.2, 0, 0],
      [0.2, 0.1, 0],
      [0, 0.1, 0],
    ];
    const mp = massProperties(
      [{ pts, region: 'wing', side: 'right', facetId: 0, flipped: false, z: 0, area: 0.02 }],
      0.08,
      [{ m: 0.001, at: [0.1, 0.05, 0] }],
    );
    const m = 0.02 * 0.08;
    expect(mp.mass).toBeCloseTo(m + 0.001, 14);
    expect(mp.inertia[8]).toBeCloseTo((m * (0.04 + 0.01)) / 12, 12);
    expect(mp.inertia[0]).toBeCloseTo((m * 0.01) / 12, 12);
    expect(mp.cg[0]).toBeCloseTo(0.1, 12);
  });
  it('places a nose weight on the keel', () => {
    const p = { ...defaultParams('dart'), noseWeight: 1, noseWeightAt: 0.03 };
    const des = buildDesign(p);
    const pt = noseWeightPoint(des, p);
    expect(pt[0]!.m).toBeCloseTo(0.001, 12);
    expect(pt[0]!.at[0]).toBeCloseTo(0.297 - 0.03, 12);
    expect(noseWeightPoint(des, defaultParams('dart'))).toEqual([]);
  });
});
