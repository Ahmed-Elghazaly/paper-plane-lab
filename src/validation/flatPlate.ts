/**
 * A bare rectangular paper plate with an added point mass, as flown by Li, Goodwill,
 * Wang & Ristroph (J. Fluid Mech. 937, A6, 2022): 15 cm span, 5.1 cm chord, 0.59 g of
 * copy paper, with weight added along the centre line to move the centre of mass.
 */
import type { V3 } from '../core/vec';
import type { SurfaceGrid } from '../aero/lattice';
import { buildAeroModel, AIR } from '../aero/model';
import { addedMass } from '../aero/addedMass';
import type { Plane } from '../plane';
import { defaultParams, buildDesign } from '../fold/designs';

export interface PlateSpec {
  span: number;
  chord: number;
  paperMass: number;
  /** Centre of mass ahead of the plate's centre, as a fraction of the chord. */
  comAhead: number;
}

export const LI_PLATE: Omit<PlateSpec, 'comAhead'> = { span: 0.15, chord: 0.051, paperMass: 0.59e-3 };

function plateGrid(span: number, chord: number, xc: number, ns: number, nc: number): SurfaceGrid {
  // body axes: x forward; the plate's centre at x = xc relative to the CG
  const nodes: V3[][] = [];
  for (let i = 0; i <= ns; i++) {
    const y = (-span / 2) * Math.cos((Math.PI * i) / ns);
    const row: V3[] = [];
    for (let j = 0; j <= nc; j++) row.push([xc + chord / 2 - (chord * j) / nc, y, 0]);
    nodes.push(row);
  }
  return { kind: 'wing', nodes, freeFirst: true, freeLast: true };
}

/** A Plane-shaped object for the flight model. The extra mass sits at the leading edge. */
export function platePlane(spec: PlateSpec): Plane {
  const { span, chord, paperMass, comAhead } = spec;
  // extra mass m at the leading edge (0.5 c ahead of centre): (m * 0.5 c) / (M + m) = comAhead * c
  const k = comAhead;
  const extra = k <= 0 ? 0 : (paperMass * k) / (0.5 - k);
  const total = paperMass + extra;
  // CG at comAhead * chord ahead of the centre; plate centre is therefore at -comAhead * chord in body x
  const xc = -k * chord;
  const grid = plateGrid(span, chord, xc, 20, 8);
  const aero = buildAeroModel({ surfaces: [grid], sRef: span * chord, bRef: span, cRef: chord });
  const fine = plateGrid(span, chord, xc, 40, 16);
  const coarse = addedMass([grid], AIR.rho);
  const fineM = addedMass([fine], AIR.rho);
  const added = fineM.map((v, i) => 2 * v - coarse[i]!);
  // inertia: plate about its centre plus parallel axis, plus the point mass
  const xm = chord / 2 - k * chord; // point mass relative to CG
  const Ixx = (paperMass * span * span) / 12;
  const Iyy = (paperMass * chord * chord) / 12 + paperMass * xc * xc + extra * xm * xm;
  const Izz = Ixx + Iyy;
  const inertia = [Ixx, 0, 0, 0, Iyy, 0, 0, 0, Izz];
  // a placeholder design keeps the Plane shape (it is not used by the flight model)
  const params = defaultParams('arrow');
  const design = buildDesign(params);
  return {
    params,
    design,
    pieces: [],
    mass: { mass: total, cg: [0, 0, 0], inertia, paperMass, pointMasses: [{ m: extra, at: [xm, 0, 0] }] },
    inertia,
    grids: {
      wing: grid,
      keel: { kind: 'keel', nodes: [], freeFirst: true, freeLast: false },
      sRef: span * chord,
      bRef: span,
      cRef: chord,
      xMac: xc + chord / 2,
      keelArea: 0,
      wingletArea: 0,
    },
    aero,
    added,
    noseX: 0,
    cgFromNose: chord / 2 - k * chord,
  };
}
