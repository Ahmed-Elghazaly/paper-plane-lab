/**
 * From the flat-folded half to the 3-D plane.
 *
 * Geometry frame G (right-handed, metres): x forward along the bottom crease (the tail at
 * x = 0, the nose at x = H), y to the plane's left, z up from the bottom crease. The
 * folded half is stood up as the right side of the fuselage: a point at (x, y) of the
 * folded half goes to (y, 0, W/2 - x), and the printed side faces right (-y). The wing,
 * winglet and elevator regions are then turned about their fold lines by rigid rotations,
 * and the left side is the mirror image.
 */
import { type V3, add, cross, dot, norm, rotateAbout, scale, sub, unit } from '../core/vec';
import { type Line2, type P2, clipHalfPlane, polygonArea, polygonCentroid } from '../core/poly2';
import { type Facet, foldedPoly } from './flatFold';
import type { DesignParams, FoldedDesign } from './designs';

export type Region = 'keel' | 'wing' | 'winglet' | 'elevator';

export interface Piece3D {
  /** Planar polygon in G. */
  pts: V3[];
  region: Region;
  side: 'right' | 'left';
  facetId: number;
  flipped: boolean;
  z: number;
  /** The piece's area, m^2 (one layer of paper). */
  area: number;
}

export interface Placement {
  /** Map a point of the folded half (right side) into G for a region. */
  map: (p: P2, region: Region) => V3;
  /** The outward unit normal of the wing fold in folded-half coordinates, and its unit direction. */
  foldDir: P2;
  foldNormal: P2;
  halfWidth: number;
}

export function placement(design: FoldedDesign): Placement {
  const c = design.width / 2;
  const { wingFold, dihedral, tipOffset, wingletAngle, elevator } = design.bends;
  const E = (p: P2): V3 => [p.y, 0, c - p.x];
  const fa = E(wingFold.a);
  const fb = E(wingFold.b);
  const foldAxis = unit(sub(fb, fa));
  const wingAngle = ((90 - dihedral) * Math.PI) / 180;
  const dx = wingFold.b.x - wingFold.a.x;
  const dy = wingFold.b.y - wingFold.a.y;
  const len = Math.hypot(dx, dy);
  const foldDir = { x: dx / len, y: dy / len };
  const foldNormal = { x: -dy / len, y: dx / len };
  const tipLine: Line2 | null =
    tipOffset === null
      ? null
      : {
          a: { x: wingFold.a.x + foldNormal.x * tipOffset, y: wingFold.a.y + foldNormal.y * tipOffset },
          b: { x: wingFold.b.x + foldNormal.x * tipOffset, y: wingFold.b.y + foldNormal.y * tipOffset },
        };
  const wing = (q: V3): V3 => rotateAbout(q, fa, foldAxis, wingAngle);
  const map = (p: P2, region: Region): V3 => {
    const q = E(p);
    if (region === 'keel') return q;
    if (region === 'wing') return wing(q);
    if (region === 'winglet' && tipLine) {
      const ta = E(tipLine.a);
      const ax = unit(sub(E(tipLine.b), ta));
      return wing(rotateAbout(q, ta, ax, (-wingletAngle * Math.PI) / 180));
    }
    if (region === 'elevator' && elevator) {
      // hinge along y = hingeY in the folded half; its axis points outward (+z in E)
      const h0: V3 = [elevator.hingeY, 0, 0];
      return wing(rotateAbout(q, h0, [0, 0, 1], (-elevator.angle * Math.PI) / 180));
    }
    return wing(q);
  };
  return { map, foldDir, foldNormal, halfWidth: c };
}

/** Which region a point of the folded half belongs to. */
export function regionOf(design: FoldedDesign, p: P2): Region {
  const c = design.width / 2;
  const { wingFold, tipOffset, elevator } = design.bends;
  const d = offsetFromFold(wingFold, p);
  if (d <= 0) return 'keel';
  if (tipOffset !== null && d >= tipOffset) return 'winglet';
  if (elevator) {
    const u = c - p.x;
    if (p.y <= elevator.hingeY && u >= elevator.u1 && u <= elevator.u2) return 'elevator';
  }
  return 'wing';
}

export function offsetFromFold(line: Line2, p: P2): number {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  return (dx * (p.y - line.a.y) - dy * (p.x - line.a.x)) / Math.hypot(dx, dy);
}

/** Split the folded half into region pieces (still 2-D, folded-half coordinates). */
export function regionPieces(design: FoldedDesign): { poly: P2[]; region: Region; facet: Facet }[] {
  const c = design.width / 2;
  const { wingFold, tipOffset, elevator } = design.bends;
  const out: { poly: P2[]; region: Region; facet: Facet }[] = [];
  const parallel = (off: number): Line2 => {
    const dx = wingFold.b.x - wingFold.a.x;
    const dy = wingFold.b.y - wingFold.a.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    return {
      a: { x: wingFold.a.x + nx * off, y: wingFold.a.y + ny * off },
      b: { x: wingFold.b.x + nx * off, y: wingFold.b.y + ny * off },
    };
  };
  const keep = (poly: P2[]) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 1e-12;
  for (const f of design.flat.facets) {
    const fp = foldedPoly(f);
    const keel = clipHalfPlane(fp, wingFold, false);
    if (keep(keel)) out.push({ poly: keel, region: 'keel', facet: f });
    let wing = clipHalfPlane(fp, wingFold, true);
    if (!keep(wing)) continue;
    if (tipOffset !== null) {
      const tip = parallel(tipOffset);
      const wl = clipHalfPlane(wing, tip, true);
      if (keep(wl)) out.push({ poly: wl, region: 'winglet', facet: f });
      wing = clipHalfPlane(wing, tip, false);
      if (!keep(wing)) continue;
    }
    if (elevator) {
      const hinge: Line2 = { a: { x: c, y: elevator.hingeY }, b: { x: 0, y: elevator.hingeY } }; // left = below
      const in1: Line2 = { a: { x: c - elevator.u1, y: 0 }, b: { x: c - elevator.u1, y: 1 } }; // left = outward (smaller x)
      const in2: Line2 = { a: { x: c - elevator.u2, y: 1 }, b: { x: c - elevator.u2, y: 0 } }; // left = inward
      const elev = clipHalfPlane(clipHalfPlane(clipHalfPlane(wing, hinge, true), in1, true), in2, true);
      if (keep(elev)) {
        out.push({ poly: elev, region: 'elevator', facet: f });
        // the rest of the wing: the wing minus the elevator box, as up to three convex parts
        const above = clipHalfPlane(wing, hinge, false);
        const below = clipHalfPlane(wing, hinge, true);
        const inner = clipHalfPlane(below, in1, false);
        const outer = clipHalfPlane(below, in2, false);
        for (const part of [above, inner, outer]) if (keep(part)) out.push({ poly: part, region: 'wing', facet: f });
        continue;
      }
    }
    out.push({ poly: wing, region: 'wing', facet: f });
  }
  return out;
}

/** All paper in 3-D: both sides of the plane, every layer. */
export function assemble(design: FoldedDesign): Piece3D[] {
  const pl = placement(design);
  const pieces: Piece3D[] = [];
  for (const { poly, region, facet } of regionPieces(design)) {
    const pts = poly.map((p) => pl.map(p, region));
    const area = Math.abs(polygonArea(poly));
    pieces.push({ pts, region, side: 'right', facetId: facet.id, flipped: facet.flipped, z: facet.z, area });
    pieces.push({
      pts: pts.map((p): V3 => [p[0], -p[1], p[2]]).reverse(),
      region,
      side: 'left',
      facetId: facet.id,
      flipped: facet.flipped,
      z: facet.z,
      area,
    });
  }
  return pieces;
}

export interface MassProps {
  /** kg */
  mass: number;
  /** Centre of mass in G, m. */
  cg: V3;
  /** Inertia tensor about the centre of mass in G axes, kg m^2, row-major 3x3. */
  inertia: number[];
  paperMass: number;
  pointMasses: { m: number; at: V3 }[];
}

/** Exact mass properties of thin planar polygons (one layer each) plus point masses. */
export function massProperties(pieces: Piece3D[], sigma: number, points: { m: number; at: V3 }[] = []): MassProps {
  let m = 0;
  const s1: V3 = [0, 0, 0];
  const J = new Array<number>(9).fill(0); // integral of r r^T dm about the origin
  for (const pc of pieces) {
    const p0 = pc.pts[0]!;
    for (let i = 1; i + 1 < pc.pts.length; i++) {
      const a = p0;
      const b = pc.pts[i]!;
      const c = pc.pts[i + 1]!;
      const area = norm(cross(sub(b, a), sub(c, a))) / 2;
      const dm = area * sigma;
      if (dm === 0) continue;
      m += dm;
      const ss = add(add(a, b), c);
      for (let k = 0; k < 3; k++) s1[k]! += (dm * ss[k]!) / 3;
      // exact second moment of a triangle: dm/12 (a a^T + b b^T + c c^T + s s^T)
      for (let r = 0; r < 3; r++)
        for (let q = 0; q < 3; q++)
          J[r * 3 + q]! += (dm / 12) * (a[r]! * a[q]! + b[r]! * b[q]! + c[r]! * c[q]! + ss[r]! * ss[q]!);
    }
  }
  const paperMass = m;
  for (const pt of points) {
    m += pt.m;
    for (let k = 0; k < 3; k++) s1[k]! += pt.m * pt.at[k]!;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) J[r * 3 + q]! += pt.m * pt.at[r]! * pt.at[q]!;
  }
  const cg = scale(s1, 1 / m);
  // parallel-axis shift to the centre of mass
  const Jc = J.map((v, idx) => v - m * cg[Math.floor(idx / 3)]! * cg[idx % 3]!);
  const tr = Jc[0]! + Jc[4]! + Jc[8]!;
  const inertia = Jc.map((v, idx) => (idx % 4 === 0 ? tr - v : -v));
  return { mass: m, cg, inertia, paperMass, pointMasses: points };
}

/** Nose weight placed on the keel, half way up the fuselage, `at` metres back from the nose. */
export function noseWeightPoint(design: FoldedDesign, params: DesignParams): { m: number; at: V3 }[] {
  if (params.noseWeight <= 0) return [];
  const x = noseX(design) - params.noseWeightAt;
  const u = (params.keelNose + params.keelTail) / 2;
  return [{ m: params.noseWeight / 1000, at: [x, 0, u * 0.5] }];
}

/** The x position of the nose (the forward-most paper) in G. */
export function noseX(design: FoldedDesign): number {
  let best = -Infinity;
  for (const f of design.flat.facets) for (const p of foldedPoly(f)) best = Math.max(best, p.y);
  return best;
}

/** Normal of a planar polygon (unit), by Newell's method. */
export function polygonNormal(pts: V3[]): V3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    nx += (p[1] - q[1]) * (p[2] + q[2]);
    ny += (p[2] - q[2]) * (p[0] + q[0]);
    nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return unit([nx, ny, nz]);
}

export const centroid2 = polygonCentroid;
export { dot };
