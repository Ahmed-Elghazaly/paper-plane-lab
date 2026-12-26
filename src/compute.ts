/**
 * One analysis of a design: build the plane, find its glides and flight modes, throw it,
 * and sample its polar. Pure and serialisable, so it runs in a Web Worker.
 */
import type { V3 } from './core/vec';
import type { DesignParams } from './fold/designs';
import { type Plane, buildPlane } from './plane';
import { type Glide, findGlides } from './flight/trim';
import { type ModeAnalysis, analyseModes } from './flight/modes';
import { type Flight, type Launch, simulate } from './flight/simulate';
import { coefficients } from './aero/model';
import { makeDynamics } from './flight/dynamics';
import { toBody } from './aero/fromDesign';

const deg = Math.PI / 180;

export interface PolarPoint {
  alpha: number; // degrees
  CL: number;
  CD: number;
  Cm: number;
  attached: number;
}

export interface Analysis {
  params: DesignParams;
  launch: Launch;
  warnings: string[];
  mass: number; // kg
  paperMass: number;
  cgFromNose: number; // m
  /** Neutral point behind the nose at the chosen glide (or at 5° if none), m. */
  npFromNose: number;
  sRef: number;
  bRef: number;
  cRef: number;
  aspect: number;
  alphaStall: number; // degrees
  vortexShare: number;
  glides: Glide[];
  glide: Glide | null;
  modes: ModeAnalysis | null;
  flight: Flight;
  polar: PolarPoint[];
  /** 3-D paper pieces in geometry axes (x forward, y left, z up), for drawing. */
  pieces: { pts: V3[]; region: string; side: string; flipped: boolean }[];
  cg: V3;
  noseX: number;
  /** Lattice panels in body axes (for drawing the airflow model). */
  panels: { corners: V3[]; surface: number }[];
  timings: { build: number; analyse: number; fly: number };
}

export function neutralPoint(pl: Plane, alpha: number, speed: number): number {
  // x where dCm/dalpha = 0: x_np = x_cg - (dCm/dCL) * cbar (body x forward, so behind = smaller)
  const h = 0.25 * deg;
  const a = coefficients(pl.aero, alpha + h, speed);
  const b = coefficients(pl.aero, alpha - h, speed);
  const dCmdCL = (a.Cm - b.Cm) / (a.CL - b.CL);
  return pl.cgFromNose - dCmdCL * pl.aero.cRef;
}

export function analyse(params: DesignParams, launch: Launch, opts: { maxTime?: number } = {}): Analysis {
  const t0 = performance.now();
  const plane = buildPlane(params);
  const t1 = performance.now();
  const glides = findGlides(plane);
  const glide = glides.find((g) => g.stable) ?? null;
  const dyn = makeDynamics(plane);
  let modes: ModeAnalysis | null = null;
  if (glide) {
    try {
      modes = analyseModes(plane, glide, dyn);
    } catch {
      modes = null;
    }
  }
  const t2 = performance.now();
  const flight = simulate(plane, launch, { maxTime: opts.maxTime ?? 20, every: 8 }, dyn);
  const t3 = performance.now();
  const polar: PolarPoint[] = [];
  for (let a = -6; a <= 60; a += 1) {
    const c = coefficients(plane.aero, a * deg, glide?.speed ?? 5);
    polar.push({ alpha: a, CL: c.CL, CD: c.CD, Cm: c.Cm, attached: c.f });
  }
  const npFromNose = neutralPoint(plane, glide?.alpha ?? 5 * deg, glide?.speed ?? 5);
  return {
    params,
    launch,
    warnings: plane.design.warnings,
    mass: plane.mass.mass,
    paperMass: plane.mass.paperMass,
    cgFromNose: plane.cgFromNose,
    npFromNose,
    sRef: plane.grids.sRef,
    bRef: plane.grids.bRef,
    cRef: plane.grids.cRef,
    aspect: (plane.grids.bRef * plane.grids.bRef) / plane.grids.sRef,
    alphaStall: plane.aero.alpha0 / deg,
    vortexShare: plane.aero.vortexShare,
    glides,
    glide,
    modes,
    flight,
    polar,
    pieces: plane.pieces.map((p) => ({ pts: p.pts, region: p.region, side: p.side, flipped: p.flipped })),
    cg: plane.mass.cg,
    noseX: plane.noseX,
    panels: plane.aero.lattice.panels.map((p) => ({ corners: p.corners, surface: p.surface })),
    timings: { build: t1 - t0, analyse: t2 - t1, fly: t3 - t2 },
  };
}

/** Elevator angle that gives the longest steady glide (stable trim, no stall), searched over 0–25°. */
export function bestElevator(params: DesignParams): { angle: number; glideRatio: number } | null {
  let best: { angle: number; glideRatio: number } | null = null;
  for (let e = 0; e <= 25; e += 1) {
    const pl = buildPlane({ ...params, elevatorAngle: e }, { noAddedMass: true });
    const g = findGlides(pl).find((x) => x.stable && !x.stalled);
    if (g && g.alpha > 1 * deg && (!best || g.glideRatio > best.glideRatio))
      best = { angle: e, glideRatio: g.glideRatio };
  }
  return best;
}

export { toBody };
