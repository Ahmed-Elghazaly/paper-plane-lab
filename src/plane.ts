/**
 * Everything about one paper plane, from its fold parameters: the folded geometry,
 * exact mass properties, the aerodynamic model and the added mass.
 */
import type { V3 } from './core/vec';
import { type DesignParams, type FoldedDesign, buildDesign } from './fold/designs';
import { type MassProps, type Piece3D, assemble, massProperties, noseWeightPoint, noseX } from './fold/assemble';
import { type GridOptions, type PlaneGrids, DEFAULT_GRID, planeGrids } from './aero/fromDesign';
import { type AeroModel, type AeroParams, AIR, type Atmosphere, buildAeroModel } from './aero/model';
import { addedMass } from './aero/addedMass';

export interface Plane {
  params: DesignParams;
  design: FoldedDesign;
  pieces: Piece3D[];
  mass: MassProps;
  /** Inertia tensor about the CG in body axes (x forward, y right, z down), row-major. */
  inertia: number[];
  grids: PlaneGrids;
  aero: AeroModel;
  /** 6 x 6 added-mass matrix about the CG in body axes. */
  added: number[];
  /** Nose x in geometry axes and the CG's distance behind it, m. */
  noseX: number;
  cgFromNose: number;
}

export interface PlaneOptions {
  grid?: GridOptions;
  atm?: Atmosphere;
  aero?: AeroParams;
  /** Skip the added-mass calculation (quasi-steady air only). */
  noAddedMass?: boolean;
}

export function buildPlane(params: DesignParams, opt: PlaneOptions = {}): Plane {
  const design = buildDesign(params);
  const pieces = assemble(design);
  const mass = massProperties(pieces, params.grammage / 1000, noseWeightPoint(design, params));
  const grid = opt.grid ?? DEFAULT_GRID;
  const grids = planeGrids(design, mass.cg, grid);
  const atm = opt.atm ?? AIR;
  const aero = buildAeroModel({
    surfaces: [grids.wing, grids.keel],
    sRef: grids.sRef,
    bRef: grids.bRef,
    cRef: grids.cRef,
    atm,
    ...(opt.aero ? { params: opt.aero } : {}),
  });
  let added = new Array<number>(36).fill(0);
  if (!opt.noAddedMass) {
    // Richardson extrapolation from two resolutions removes most of the edge-singularity error
    const coarse = addedMass([grids.wing, grids.keel], atm.rho);
    const fineGrids = planeGrids(design, mass.cg, {
      ...grid,
      spanStations: grid.spanStations * 2,
      wingletStations: grid.wingletStations * 2,
      chordPanels: grid.chordPanels * 2,
      elevatorPanels: grid.elevatorPanels * 2,
      keelStations: grid.keelStations * 2,
    });
    const fine = addedMass([fineGrids.wing, fineGrids.keel], atm.rho);
    added = fine.map((v, i) => 2 * v - coarse[i]!);
  }
  // geometry axes (x fwd, y left, z up) -> body axes (x fwd, y right, z down): flip y and z
  const sgn = [1, -1, -1];
  const inertia = mass.inertia.map((v, i) => v * sgn[Math.floor(i / 3)]! * sgn[i % 3]!);
  const nx = noseX(design);
  return { params, design, pieces, mass, inertia, grids, aero, added, noseX: nx, cgFromNose: nx - mass.cg[0] };
}

/** A body-axis point from a geometry-axis point. */
export const bodyPoint = (pl: Plane, p: V3): V3 => [
  p[0] - pl.mass.cg[0],
  -(p[1] - pl.mass.cg[1]),
  -(p[2] - pl.mass.cg[2]),
];
