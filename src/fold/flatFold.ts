/**
 * A flat-folding engine for one half of the sheet.
 *
 * Paper planes are mirror-symmetric, so only the left half of the sheet (x from 0 to
 * W/2, the centre line at x = W/2) is folded. The paper is a set of facets: each is one
 * layer of paper, a polygon in sheet coordinates with the affine map that takes it to
 * where it now lies. A fold splits every selected facet that crosses the fold line,
 * reflects the moving part across the line and stacks it on top (valley fold, towards
 * the viewer) or underneath (mountain fold). Area, and so mass, is conserved exactly.
 *
 * Coordinates: metres; x to the right and y up the sheet as seen from the printed
 * ("front") side, origin at the bottom-left corner. The nose of the plane is at y = H.
 */
import {
  type Affine2,
  type Line2,
  type P2,
  affineIdentity,
  applyAffine,
  clipHalfPlane,
  composeAffine,
  invertAffine,
  lineThroughPolygon,
  pointAt,
  polygonArea,
  polygonCentroid,
  reflectionAffine,
  side,
} from '../core/poly2';

export type FoldKind = 'valley' | 'mountain';

export interface Facet {
  id: number;
  /** The layer's outline in sheet coordinates (unfolded), counter-clockwise. */
  poly: P2[];
  /** Sheet coordinates -> folded position. */
  m: Affine2;
  /** True when the back of the paper faces the viewer. */
  flipped: boolean;
  /** Stacking order; larger is nearer the viewer. */
  z: number;
  tags: string[];
}

/** A crease or cut on the unfolded sheet, as seen from the printed side. */
export interface Crease {
  a: P2;
  b: P2;
  kind: FoldKind | 'cut';
  step: number;
}

export interface FoldState {
  facets: Facet[];
  creases: Crease[];
  nextId: number;
}

export interface FoldOp {
  /** The fold line in current folded coordinates. */
  line: Line2;
  /** Move the paper on the left of the directed line (otherwise the right). */
  moveLeft: boolean;
  kind: FoldKind;
  /** Which layers take part; all layers by default. */
  select?: (facet: Facet, foldedCentroid: P2) => boolean;
  /** Tag added to every piece that moves. */
  tag?: string;
  step: number;
}

const AREA_EPS = 1e-12; // m^2 (1 mm^2 is 1e-6)

export const foldedPoly = (f: Facet): P2[] => f.poly.map((p) => applyAffine(f.m, p));

/** The left half of a W x H sheet, flat and unfolded. */
export function halfSheet(width: number, height: number): FoldState {
  const w2 = width / 2;
  return {
    facets: [
      {
        id: 0,
        poly: [
          { x: 0, y: 0 },
          { x: w2, y: 0 },
          { x: w2, y: height },
          { x: 0, y: height },
        ],
        m: affineIdentity(),
        flipped: false,
        z: 0,
        tags: ['sheet'],
      },
    ],
    creases: [],
    nextId: 1,
  };
}

/** The crease kind as seen on the printed side, for a fold made towards the viewer (valley) or away. */
function kindOnFront(kind: FoldKind, flipped: boolean): FoldKind {
  if (!flipped) return kind;
  return kind === 'valley' ? 'mountain' : 'valley';
}

export function applyFold(state: FoldState, op: FoldOp): FoldState {
  const refl = reflectionAffine(op.line);
  let nextId = state.nextId;
  const staying: Facet[] = [];
  const moving: Facet[] = [];
  const creases = state.creases.slice();
  for (const f of state.facets) {
    const fp = foldedPoly(f);
    const centroid = polygonCentroid(fp);
    if (op.select && !op.select(f, centroid)) {
      staying.push(f);
      continue;
    }
    const inv = invertAffine(f.m);
    const movePart = clipHalfPlane(fp, op.line, op.moveLeft);
    const stayPart = clipHalfPlane(fp, op.line, !op.moveLeft);
    const aMove = movePart.length >= 3 ? Math.abs(polygonArea(movePart)) : 0;
    const aStay = stayPart.length >= 3 ? Math.abs(polygonArea(stayPart)) : 0;
    if (aMove < AREA_EPS) {
      staying.push(f);
      continue;
    }
    if (aStay >= AREA_EPS) {
      staying.push({ ...f, id: nextId++, poly: toSheet(stayPart, inv) });
      const seg = lineThroughPolygon(fp, op.line);
      if (seg) {
        creases.push({
          a: applyAffine(inv, pointAt(op.line, seg[0])),
          b: applyAffine(inv, pointAt(op.line, seg[1])),
          kind: kindOnFront(op.kind, f.flipped),
          step: op.step,
        });
      }
    }
    const poly = aStay >= AREA_EPS ? toSheet(movePart, inv) : f.poly;
    moving.push({
      id: nextId++,
      poly,
      m: composeAffine(refl, f.m),
      flipped: !f.flipped,
      z: f.z,
      tags: op.tag && !f.tags.includes(op.tag) ? [...f.tags, op.tag] : f.tags,
    });
  }
  if (moving.length > 0) {
    const zs = state.facets.map((f) => f.z);
    const maxZ = Math.max(...zs);
    const minZ = Math.min(...zs);
    const mMax = Math.max(...moving.map((f) => f.z));
    const mMin = Math.min(...moving.map((f) => f.z));
    for (const f of moving) {
      // the moving stack turns over: its top layer ends up at the bottom of the new pile
      f.z = op.kind === 'valley' ? maxZ + 1 + (mMax - f.z) : minZ - 1 - (f.z - mMin);
    }
  }
  return { facets: [...staying, ...moving], creases, nextId };
}

function toSheet(folded: P2[], inv: Affine2): P2[] {
  const poly = folded.map((p) => applyAffine(inv, p));
  return polygonArea(poly) < 0 ? poly.reverse() : poly;
}

/**
 * Record creases where every layer whose edge lies along `line` is folded there
 * (used for folds along an edge of the folded half, such as folding the plane in half).
 * Only edges where the paper continues are creases: `continues` says whether an edge,
 * in sheet coordinates, is such an edge (for the centre fold, edges on the centre line).
 */
export function creasesAlongEdge(
  state: FoldState,
  line: Line2,
  kind: FoldKind,
  step: number,
  continues: (a: P2, b: P2) => boolean = () => true,
  tol = 1e-7,
): Crease[] {
  const out: Crease[] = [];
  const len = Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
  for (const f of state.facets) {
    const fp = foldedPoly(f);
    const inv = invertAffine(f.m);
    for (let i = 0; i < fp.length; i++) {
      const p = fp[i]!;
      const q = fp[(i + 1) % fp.length]!;
      if (Math.abs(side(line, p) / len) < tol && Math.abs(side(line, q) / len) < tol) {
        if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-6) continue;
        const a = applyAffine(inv, p);
        const b = applyAffine(inv, q);
        if (!continues(a, b)) continue;
        out.push({ a, b, kind: kindOnFront(kind, f.flipped), step });
      }
    }
  }
  return out;
}

/** Creases (or cuts) made where the given line crosses layers, without moving anything (a crease for a 3-D bend). */
export function creasesAcross(
  state: FoldState,
  line: Line2,
  kind: FoldKind | 'cut',
  step: number,
  clip?: (p: P2) => boolean,
): Crease[] {
  const out: Crease[] = [];
  for (const f of state.facets) {
    const fp = foldedPoly(f);
    const seg = lineThroughPolygon(fp, line);
    if (!seg) continue;
    let a = pointAt(line, seg[0]);
    let b = pointAt(line, seg[1]);
    if (clip) {
      // keep only the portion of the segment that satisfies clip (sampled; the clip is a half-plane in practice)
      const n = 64;
      let first = -1;
      let last = -1;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (clip({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) {
          if (first < 0) first = i;
          last = i;
        }
      }
      if (first < 0 || last === first) continue;
      const a2 = { x: a.x + ((b.x - a.x) * first) / n, y: a.y + ((b.y - a.y) * first) / n };
      const b2 = { x: a.x + ((b.x - a.x) * last) / n, y: a.y + ((b.y - a.y) * last) / n };
      a = a2;
      b = b2;
    }
    const inv = invertAffine(f.m);
    out.push({
      a: applyAffine(inv, a),
      b: applyAffine(inv, b),
      kind: kind === 'cut' ? 'cut' : kindOnFront(kind, f.flipped),
      step,
    });
  }
  return out;
}

/** Total paper area of the folded half (conserved by every fold). */
export const totalArea = (s: FoldState): number => s.facets.reduce((a, f) => a + Math.abs(polygonArea(f.poly)), 0);

/** Bounding box of the folded half. */
export function foldedBounds(s: FoldState): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const f of s.facets)
    for (const p of foldedPoly(f)) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  return { minX, maxX, minY, maxY };
}
