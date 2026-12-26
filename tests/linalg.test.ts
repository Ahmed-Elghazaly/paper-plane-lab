import { describe, expect, it } from 'vitest';
import { eigenvalues, solve } from '../src/core/linalg';

const sortC = (a: { re: number; im: number }[]) => [...a].sort((p, q) => p.re - q.re || p.im - q.im);

describe('linear algebra', () => {
  it('solves a linear system', () => {
    const x = solve(
      [
        [2, 1, -1],
        [-3, -1, 2],
        [-2, 1, 2],
      ],
      [8, -11, -3],
    );
    expect(x[0]).toBeCloseTo(2, 12);
    expect(x[1]).toBeCloseTo(3, 12);
    expect(x[2]).toBeCloseTo(-1, 12);
  });

  it('finds real and complex eigenvalues', () => {
    // companion matrix of (x-1)(x-2)(x^2+2x+5): roots 1, 2, -1 +/- 2i
    // x^4 - x^3 + x^2 - 11x + 10
    const ev = sortC(
      eigenvalues([
        [1, -1, 11, -10],
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ]),
    );
    expect(ev[0]!.re).toBeCloseTo(-1, 10);
    expect(ev[0]!.im).toBeCloseTo(-2, 10);
    expect(ev[1]!.im).toBeCloseTo(2, 10);
    expect(ev[2]!.re).toBeCloseTo(1, 10);
    expect(ev[3]!.re).toBeCloseTo(2, 10);
  });

  it('handles a symmetric matrix and an 8x8 block system', () => {
    const ev = sortC(
      eigenvalues([
        [2, -1, 0],
        [-1, 2, -1],
        [0, -1, 2],
      ]),
    );
    expect(ev.map((e) => e.re)).toEqual([
      expect.closeTo(2 - Math.SQRT2, 10),
      expect.closeTo(2, 10),
      expect.closeTo(2 + Math.SQRT2, 10),
    ]);
    // two decoupled damped oscillators and four decays
    const m: number[][] = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
    const osc = (i: number, wn: number, z: number) => {
      m[i]![i + 1] = 1;
      m[i + 1]![i] = -wn * wn;
      m[i + 1]![i + 1] = -2 * z * wn;
    };
    osc(0, 3, 0.1);
    osc(2, 0.5, -0.05);
    m[4]![4] = -1;
    m[5]![5] = -7;
    m[6]![6] = 0.3;
    m[7]![7] = 0;
    m[4]![5] = 2;
    const e = eigenvalues(m);
    const has = (re: number, im: number) =>
      e.some((x) => Math.abs(x.re - re) < 1e-9 && Math.abs(Math.abs(x.im) - Math.abs(im)) < 1e-9);
    expect(has(-0.3, 3 * Math.sqrt(1 - 0.01))).toBe(true);
    expect(has(0.025, 0.5 * Math.sqrt(1 - 0.0025))).toBe(true);
    expect(has(-7, 0)).toBe(true);
    expect(has(0.3, 0)).toBe(true);
    expect(has(0, 0)).toBe(true);
  });
});
