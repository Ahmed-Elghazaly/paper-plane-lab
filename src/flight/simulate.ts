/** Throw a plane and follow it until it lands (or the time runs out). */
import type { V3 } from '../core/vec';
import type { Plane } from '../plane';
import {
  type Dynamics,
  type FlightState,
  bodyToEarth,
  eulerFromQuat,
  makeDynamics,
  quatFromEuler,
  rk4,
} from './dynamics';
import { evaluate } from '../aero/model';
import type { State6 } from '../aero/kj';

const deg = Math.PI / 180;

export interface Launch {
  /** m/s */
  speed: number;
  /** Launch angle of the path above level, degrees. */
  angle: number;
  /** Nose above the launch path (angle of attack at release), degrees. */
  noseUp: number;
  /** Bank at release, degrees (right wing down is positive). */
  bank: number;
  /** Release height above the floor, m. */
  height: number;
  /** Wind along the throw (positive = head wind), m/s. */
  headWind: number;
}

export const DEFAULT_LAUNCH: Launch = { speed: 6, angle: 0, noseUp: 0, bank: 0, height: 1.8, headWind: 0 };

export interface Sample {
  t: number;
  pos: V3; // earth: x along the throw, y right, z down
  q: number[];
  speed: number;
  alpha: number;
  beta: number;
  phi: number;
  theta: number;
  psi: number;
  attached: number;
}

export type Outcome = 'glide' | 'dive' | 'stall' | 'loop' | 'tumble' | 'spiral' | 'timeout';

export interface Flight {
  samples: Sample[];
  /** Horizontal distance from the release point to touchdown, m. */
  distance: number;
  time: number;
  maxHeight: number;
  outcome: Outcome;
  /** Plain-words summary of what happened. */
  notes: string[];
  landed: boolean;
}

export interface SimOptions {
  dt?: number;
  maxTime?: number;
  /** Keep every n-th step as a sample. */
  every?: number;
}

export function simulate(
  plane: Plane,
  launch: Launch,
  opt: SimOptions = {},
  dyn: Dynamics = makeDynamics(plane),
): Flight {
  const dt = opt.dt ?? 0.001;
  const maxTime = opt.maxTime ?? 30;
  const every = opt.every ?? 10;
  const pitch = (launch.angle + launch.noseUp) * deg;
  const q0 = quatFromEuler(launch.bank * deg, pitch, 0);
  // body velocity: speed along the launch path, i.e. at angle of attack noseUp
  const a = launch.noseUp * deg;
  const vb: V3 = [launch.speed * Math.cos(a), 0, launch.speed * Math.sin(a)];
  // wind: air moving towards -x in earth axes; the model sees the body velocity relative to the air
  let s: FlightState = [0, 0, -launch.height, ...q0, ...vb, 0, 0, 0];
  const samples: Sample[] = [];
  let t = 0;
  let maxH = launch.height;
  let rollTurn = 0;
  let lastPhi = launch.bank * deg;
  let stalledTime = 0;
  let maxSpeed = launch.speed;
  let landed = false;
  const windBody = (q: number[]): V3 => {
    // wind velocity in earth axes is (-headWind, 0, 0); the air-relative body velocity is V - R^T wind
    const w = bodyToEarth([q[0]!, -q[1]!, -q[2]!, -q[3]!], [-launch.headWind, 0, 0]);
    return w;
  };
  const record = () => {
    const q = [s[3]!, s[4]!, s[5]!, s[6]!];
    const wb = windBody(q);
    const va: State6 = [s[7]! - wb[0], s[8]! - wb[1], s[9]! - wb[2], s[10]!, s[11]!, s[12]!];
    const r = evaluate(plane.aero, va);
    const e = eulerFromQuat(q);
    samples.push({
      t,
      pos: [s[0]!, s[1]!, s[2]!],
      q,
      speed: Math.hypot(va[0], va[1], va[2]),
      alpha: r.alpha,
      beta: r.beta,
      phi: e.phi,
      theta: e.theta,
      psi: e.psi,
      attached: r.attached,
    });
  };
  record();
  let step = 0;
  // with wind, integrate in air-relative velocity and add the wind to the position rate
  while (t < maxTime) {
    const prev = s;
    if (launch.headWind !== 0) {
      // convert to air-relative state, step, and convert back (wind is uniform and steady)
      const q = [s[3]!, s[4]!, s[5]!, s[6]!];
      const wb = windBody(q);
      const sa = s.slice();
      sa[7] = s[7]! - wb[0];
      sa[8] = s[8]! - wb[1];
      sa[9] = s[9]! - wb[2];
      const na = rk4(dyn, sa, dt);
      const qn = [na[3]!, na[4]!, na[5]!, na[6]!];
      const wn = windBody(qn);
      // position: air-relative motion plus the wind's drift
      na[0] = na[0]! - launch.headWind * dt;
      na[7] = na[7]! + wn[0];
      na[8] = na[8]! + wn[1];
      na[9] = na[9]! + wn[2];
      s = na;
    } else s = rk4(dyn, s, dt);
    t += dt;
    step++;
    if (!s.every(Number.isFinite)) break;
    const e = eulerFromQuat([s[3]!, s[4]!, s[5]!, s[6]!]);
    let dph = e.phi - lastPhi;
    if (dph > Math.PI) dph -= 2 * Math.PI;
    if (dph < -Math.PI) dph += 2 * Math.PI;
    rollTurn += dph;
    lastPhi = e.phi;
    maxH = Math.max(maxH, -s[2]!);
    const sp = Math.hypot(s[7]!, s[8]!, s[9]!);
    maxSpeed = Math.max(maxSpeed, sp);
    if (step % every === 0) record();
    const al = Math.atan2(s[9]!, s[7]!);
    if (plane.aero.alpha0 < Math.PI / 2 && Math.abs(al) > plane.aero.alpha0) stalledTime += dt;
    if (s[2]! >= 0) {
      // touchdown: interpolate to z = 0
      const f = prev[2]! / (prev[2]! - s[2]!);
      s = prev.map((v, i) => v + (s[i]! - v) * f);
      t -= dt * (1 - f);
      record();
      landed = true;
      break;
    }
  }
  const last = samples[samples.length - 1]!;
  const distance = Math.hypot(last.pos[0], last.pos[1]);
  const notes: string[] = [];
  let outcome: Outcome = 'glide';
  const tumbling = samples.some((x) => Math.abs(Math.cos(x.theta) * Math.cos(x.phi)) < 0.2 && x.attached < 0.5);
  const flips = Math.abs(rollTurn) > 1.5 * Math.PI;
  const steepEnd = last.theta < -40 * deg && last.speed > 1.6 * (samples[0]!.speed || 1);
  // classify what the plane did
  const loopUp = samples.some((x, i) => i > 0 && Math.cos(x.theta) * Math.cos(x.phi) < -0.3);
  if (!landed) outcome = 'timeout';
  else if (loopUp && !tumbling) outcome = 'loop';
  else if (tumbling) outcome = 'tumble';
  else if (flips || Math.abs(last.phi) > 60 * deg) outcome = 'spiral';
  else if (stalledTime > 0.15) outcome = 'stall';
  else if (steepEnd || (last.theta < -35 * deg && distance < 2 * launch.height)) outcome = 'dive';
  return { samples, distance, time: t, maxHeight: maxH, outcome, notes, landed };
}
