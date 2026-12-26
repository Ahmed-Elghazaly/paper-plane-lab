/**
 * Six-degree-of-freedom rigid-body flight with added mass.
 *
 * State: earth position (x forward along the launch, y right, z down), the attitude
 * quaternion (body to earth), body velocity (u, v, w) and body rates (p, q, r).
 * The aerodynamic forces are quasi-steady (they depend on the current motion); the
 * acceleration reaction of the air is the added-mass matrix times the body
 * accelerations, which joins the rigid-body mass matrix on the left-hand side.
 */
import { type V3, cross } from '../core/vec';
import { luFactor, luSolve, type LU } from '../core/linalg';
import { evaluate } from '../aero/model';
import type { State6 } from '../aero/kj';
import type { Plane } from '../plane';

export const G = 9.80665;

/** [x, y, z, q0, q1, q2, q3, u, v, w, p, q, r] */
export type FlightState = number[];

export interface Dynamics {
  plane: Plane;
  massLU: LU;
  mass: number;
  inertia: number[];
}

export function makeDynamics(plane: Plane): Dynamics {
  const m = plane.mass.mass;
  const I = plane.inertia;
  const M = new Float64Array(36);
  for (let i = 0; i < 3; i++) M[i * 6 + i] = m;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[(3 + i) * 6 + 3 + j] = I[i * 3 + j]!;
  for (let i = 0; i < 36; i++) M[i]! += plane.added[i]!;
  return { plane, massLU: luFactor(M, 6), mass: m, inertia: I };
}

/** Rotate a body vector to earth axes with quaternion q = (q0, q1, q2, q3). */
export function bodyToEarth(q: number[], v: V3): V3 {
  const [a, b, c, d] = q as [number, number, number, number];
  return [
    (a * a + b * b - c * c - d * d) * v[0] + 2 * (b * c - a * d) * v[1] + 2 * (b * d + a * c) * v[2],
    2 * (b * c + a * d) * v[0] + (a * a - b * b + c * c - d * d) * v[1] + 2 * (c * d - a * b) * v[2],
    2 * (b * d - a * c) * v[0] + 2 * (c * d + a * b) * v[1] + (a * a - b * b - c * c + d * d) * v[2],
  ];
}

export function earthToBody(q: number[], v: V3): V3 {
  return bodyToEarth([q[0]!, -q[1]!, -q[2]!, -q[3]!], v);
}

export function quatFromEuler(phi: number, theta: number, psi: number): number[] {
  const [cr, sr] = [Math.cos(phi / 2), Math.sin(phi / 2)];
  const [cp, sp] = [Math.cos(theta / 2), Math.sin(theta / 2)];
  const [cy, sy] = [Math.cos(psi / 2), Math.sin(psi / 2)];
  return [
    cr * cp * cy + sr * sp * sy,
    sr * cp * cy - cr * sp * sy,
    cr * sp * cy + sr * cp * sy,
    cr * cp * sy - sr * sp * cy,
  ];
}

export function eulerFromQuat(q: number[]): { phi: number; theta: number; psi: number } {
  const [a, b, c, d] = q as [number, number, number, number];
  const phi = Math.atan2(2 * (a * b + c * d), 1 - 2 * (b * b + c * c));
  const theta = Math.asin(Math.max(-1, Math.min(1, 2 * (a * c - d * b))));
  const psi = Math.atan2(2 * (a * d + b * c), 1 - 2 * (c * c + d * d));
  return { phi, theta, psi };
}

export interface Derivative {
  d: number[];
  aero: ReturnType<typeof evaluate>;
}

export function derivative(dyn: Dynamics, s: FlightState): Derivative {
  const q = [s[3]!, s[4]!, s[5]!, s[6]!];
  const V: V3 = [s[7]!, s[8]!, s[9]!];
  const w: V3 = [s[10]!, s[11]!, s[12]!];
  const aero = evaluate(dyn.plane.aero, [V[0], V[1], V[2], w[0], w[1], w[2]] as State6);
  const m = dyn.mass;
  const g = earthToBody(q, [0, 0, m * G]);
  const mV = cross(w, [m * V[0], m * V[1], m * V[2]]);
  const I = dyn.inertia;
  const Iw: V3 = [
    I[0]! * w[0] + I[1]! * w[1] + I[2]! * w[2],
    I[3]! * w[0] + I[4]! * w[1] + I[5]! * w[2],
    I[6]! * w[0] + I[7]! * w[1] + I[8]! * w[2],
  ];
  const wIw = cross(w, Iw);
  const rhs = [
    aero.force[0] + g[0] - mV[0],
    aero.force[1] + g[1] - mV[1],
    aero.force[2] + g[2] - mV[2],
    aero.moment[0] - wIw[0],
    aero.moment[1] - wIw[1],
    aero.moment[2] - wIw[2],
  ];
  const acc = luSolve(dyn.massLU, rhs);
  const pos = bodyToEarth(q, V);
  const [a, b, c, dd] = q as [number, number, number, number];
  const dq = [
    0.5 * (-b * w[0] - c * w[1] - dd * w[2]),
    0.5 * (a * w[0] + c * w[2] - dd * w[1]),
    0.5 * (a * w[1] - b * w[2] + dd * w[0]),
    0.5 * (a * w[2] + b * w[1] - c * w[0]),
  ];
  return { d: [pos[0], pos[1], pos[2], dq[0]!, dq[1]!, dq[2]!, dq[3]!, ...acc], aero };
}

export function rk4(dyn: Dynamics, s: FlightState, dt: number): FlightState {
  const k1 = derivative(dyn, s).d;
  const s2 = s.map((v, i) => v + 0.5 * dt * k1[i]!);
  const k2 = derivative(dyn, s2).d;
  const s3 = s.map((v, i) => v + 0.5 * dt * k2[i]!);
  const k3 = derivative(dyn, s3).d;
  const s4 = s.map((v, i) => v + dt * k3[i]!);
  const k4 = derivative(dyn, s4).d;
  const out = s.map((v, i) => v + (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
  const n = Math.hypot(out[3]!, out[4]!, out[5]!, out[6]!);
  for (let i = 3; i < 7; i++) out[i]! /= n;
  return out;
}
