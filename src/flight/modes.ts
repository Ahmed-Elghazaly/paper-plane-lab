/**
 * Small-disturbance flight modes about a steady glide: the numerical Jacobian of the full
 * nonlinear equations (with Euler angles in place of the quaternion), split into the
 * longitudinal (u, w, q, theta) and lateral (v, p, r, phi) sets, which decouple for a
 * symmetric plane in symmetric flight. The eigenvalues are the classical modes.
 */
import { type Complex, eigenvalues } from '../core/linalg';
import type { Plane } from '../plane';
import type { Glide } from './trim';
import { type Dynamics, derivative, makeDynamics, quatFromEuler } from './dynamics';

export interface Mode {
  name: 'short period' | 'phugoid' | 'roll' | 'spiral' | 'Dutch roll' | 'pitch' | 'heave';
  eig: Complex;
  /** Period (s) for oscillations, otherwise 0. */
  period: number;
  /** Time to halve (stable) or to double (unstable), s. */
  halfOrDouble: number;
  stable: boolean;
  damping: number;
}

/** State x = [u, v, w, p, q, r, phi, theta]; heading and position do not matter. */
function f(dyn: Dynamics, x: number[], psi = 0): number[] {
  const q = quatFromEuler(x[6]!, x[7]!, psi);
  const s = [0, 0, 0, ...q, x[0]!, x[1]!, x[2]!, x[3]!, x[4]!, x[5]!];
  const d = derivative(dyn, s).d;
  const p = x[3]!;
  const qq = x[4]!;
  const r = x[5]!;
  const phi = x[6]!;
  const th = x[7]!;
  // Euler-angle rates from body rates
  const phiDot = p + Math.tan(th) * (qq * Math.sin(phi) + r * Math.cos(phi));
  const thDot = qq * Math.cos(phi) - r * Math.sin(phi);
  return [d[7]!, d[8]!, d[9]!, d[10]!, d[11]!, d[12]!, phiDot, thDot];
}

export function jacobian(dyn: Dynamics, x0: number[]): number[][] {
  const n = x0.length;
  const J: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let j = 0; j < n; j++) {
    const h = j < 3 ? 1e-4 * Math.max(1, Math.abs(x0[j]!)) : 1e-5;
    const xp = x0.slice();
    const xm = x0.slice();
    xp[j]! += h;
    xm[j]! -= h;
    const fp = f(dyn, xp);
    const fm = f(dyn, xm);
    for (let i = 0; i < n; i++) J[i]![j] = (fp[i]! - fm[i]!) / (2 * h);
  }
  return J;
}

export interface ModeAnalysis {
  longitudinal: Mode[];
  lateral: Mode[];
  jacobian: number[][];
}

const describe = (e: Complex, name: Mode['name']): Mode => {
  const wn = Math.hypot(e.re, e.im);
  return {
    name,
    eig: e,
    period: e.im !== 0 ? (2 * Math.PI) / Math.abs(e.im) : 0,
    halfOrDouble: e.re !== 0 ? Math.LN2 / Math.abs(e.re) : Infinity,
    stable: e.re < 0,
    damping: wn > 0 ? -e.re / wn : 0,
  };
};

export function analyseModes(plane: Plane, glide: Glide, dyn: Dynamics = makeDynamics(plane)): ModeAnalysis {
  const x0 = [glide.speed * Math.cos(glide.alpha), 0, glide.speed * Math.sin(glide.alpha), 0, 0, 0, 0, glide.theta];
  const J = jacobian(dyn, x0);
  const pick = (idx: number[]) => idx.map((i) => idx.map((j) => J[i]![j]!));
  const lon = eigenvalues(pick([0, 2, 4, 7]));
  const lat = eigenvalues(pick([1, 3, 5, 6]));
  // longitudinal: complex pairs (one of each); the faster is the short period
  const lonModes: Mode[] = [];
  const lonC = lon.filter((e) => e.im > 1e-9);
  const lonR = lon.filter((e) => Math.abs(e.im) <= 1e-9).sort((a, b) => Math.abs(b.re) - Math.abs(a.re));
  const byFreq = [...lonC].sort((a, b) => Math.hypot(b.re, b.im) - Math.hypot(a.re, a.im));
  if (byFreq.length === 2) {
    lonModes.push(describe(byFreq[0]!, 'short period'), describe(byFreq[1]!, 'phugoid'));
  } else if (byFreq.length === 1) {
    // one oscillation and two real roots: the oscillation is the phugoid if it is the slow one
    const c = byFreq[0]!;
    const fastReal = lonR[0];
    if (fastReal && Math.abs(fastReal.re) > Math.hypot(c.re, c.im)) {
      lonModes.push(describe(c, 'phugoid'));
      for (const r of lonR) lonModes.push(describe(r, Math.abs(r.re) > Math.hypot(c.re, c.im) ? 'pitch' : 'heave'));
    } else {
      lonModes.push(describe(c, 'short period'));
      for (const r of lonR) lonModes.push(describe(r, 'heave'));
    }
  } else for (const r of lonR) lonModes.push(describe(r, 'pitch'));
  const latModes: Mode[] = [];
  const latC = lat.filter((e) => e.im > 1e-9);
  const latR = lat.filter((e) => Math.abs(e.im) <= 1e-9).sort((a, b) => Math.abs(b.re) - Math.abs(a.re));
  for (const c of latC) latModes.push(describe(c, 'Dutch roll'));
  if (latR.length >= 2) {
    latModes.push(describe(latR[0]!, 'roll'));
    latModes.push(describe(latR[latR.length - 1]!, 'spiral'));
    for (const r of latR.slice(1, -1)) latModes.push(describe(r, 'roll'));
  } else for (const r of latR) latModes.push(describe(r, 'spiral'));
  return { longitudinal: lonModes, lateral: latModes, jacobian: J };
}
