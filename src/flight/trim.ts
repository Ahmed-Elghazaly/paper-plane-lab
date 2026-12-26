/**
 * Steady glides: the angles of attack at which the pitching moment about the CG is zero,
 * and for each, the speed and glide angle at which lift, drag and weight balance.
 */
import { coefficients, evaluate } from '../aero/model';
import type { State6 } from '../aero/kj';
import type { Plane } from '../plane';
import { G } from './dynamics';

const deg = Math.PI / 180;

export interface Glide {
  /** Angle of attack, rad. */
  alpha: number;
  speed: number;
  /** Flight-path angle (negative = descending), rad, and the body pitch angle. */
  gamma: number;
  theta: number;
  glideRatio: number;
  sinkRate: number;
  CL: number;
  CD: number;
  /** dCm/dalpha at the trim point (per radian); negative means it returns to trim. */
  cmAlpha: number;
  /** Neutral point ahead of (+) or behind (-) the CG, as a fraction of the mean chord: the static margin. */
  staticMargin: number;
  stable: boolean;
  /** Is the glide past the stall (flow partly separated)? */
  stalled: boolean;
  reynolds: number;
}

/** Pitching moment coefficient about the CG in symmetric flight. */
export function cmAt(pl: Plane, alpha: number, speed: number): number {
  return coefficients(pl.aero, alpha, speed).Cm;
}

/** Balance the forces at angle of attack alpha: speed, glide angle and pitch. */
export function balance(pl: Plane, alpha: number): { speed: number; gamma: number; theta: number } {
  const W = pl.mass.mass * G;
  let V = 5;
  let theta = 0;
  for (let it = 0; it < 30; it++) {
    const s: State6 = [V * Math.cos(alpha), 0, V * Math.sin(alpha), 0, 0, 0];
    const F = evaluate(pl.aero, s).force;
    const mag = Math.hypot(F[0], F[2]);
    // the aerodynamic force must point straight up: up in body axes is (sin theta, 0, -cos theta)
    theta = Math.atan2(F[0], -F[2]);
    const Vn = V * Math.sqrt(W / Math.max(mag, 1e-12));
    if (Math.abs(Vn - V) < 1e-10 * V) {
      V = Vn;
      break;
    }
    V = Vn;
  }
  return { speed: V, gamma: theta - alpha, theta };
}

export function findGlides(pl: Plane, range: [number, number] = [-10 * deg, 80 * deg]): Glide[] {
  const out: Glide[] = [];
  const n = 180;
  const sample = (a: number) => cmAt(pl, a, balance(pl, a).speed);
  let a0 = range[0];
  let c0 = sample(a0);
  for (let i = 1; i <= n; i++) {
    const a1 = range[0] + ((range[1] - range[0]) * i) / n;
    const c1 = sample(a1);
    if ((c0 > 0 && c1 <= 0) || (c0 < 0 && c1 >= 0)) {
      // bisection
      let lo = a0;
      let hi = a1;
      let clo = c0;
      for (let k = 0; k < 50; k++) {
        const mid = (lo + hi) / 2;
        const cm = sample(mid);
        if ((clo > 0 && cm > 0) || (clo < 0 && cm < 0)) {
          lo = mid;
          clo = cm;
        } else hi = mid;
      }
      const alpha = (lo + hi) / 2;
      const { speed, gamma, theta } = balance(pl, alpha);
      if (speed < 60 && gamma < 0 && Math.cos(theta) > 0) {
        const h = 0.2 * deg;
        const cp = coefficients(pl.aero, alpha + h, speed);
        const cmn = coefficients(pl.aero, alpha - h, speed);
        const c = coefficients(pl.aero, alpha, speed);
        const cmAlpha = (cp.Cm - cmn.Cm) / (2 * h);
        const clAlpha = (cp.CL - cmn.CL) / (2 * h);
        if (c.CL <= 0) {
          a0 = a1;
          c0 = c1;
          continue;
        }
        out.push({
          alpha,
          speed,
          gamma,
          theta,
          glideRatio: c.CL / c.CD,
          sinkRate: -speed * Math.sin(gamma),
          CL: c.CL,
          CD: c.CD,
          cmAlpha,
          staticMargin: clAlpha !== 0 ? -cmAlpha / clAlpha : 0,
          stable: cmAlpha < 0,
          stalled: c.f < 0.999,
          reynolds: (speed * pl.aero.cRef) / pl.aero.atm.nu,
        });
      }
    }
    a0 = a1;
    c0 = c1;
  }
  return out;
}

/** The glide a thrown plane settles into: the stable trim with the smallest angle of attack. */
export function primaryGlide(pl: Plane): Glide | null {
  const g = findGlides(pl).filter((x) => x.stable);
  return g[0] ?? null;
}

/** The angle of attack giving the best lift-to-drag ratio (with no trim requirement), at the given speed. */
export function bestLD(pl: Plane, speed = 5): { alpha: number; ld: number } {
  let best = { alpha: 0, ld: -Infinity };
  for (let a = 0.5; a <= 30; a += 0.25) {
    const c = coefficients(pl.aero, a * deg, speed);
    if (c.CL / c.CD > best.ld) best = { alpha: a * deg, ld: c.CL / c.CD };
  }
  return best;
}
