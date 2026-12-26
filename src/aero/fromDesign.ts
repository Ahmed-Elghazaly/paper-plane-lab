/**
 * Turn a folded design into lifting-surface grids in body axes.
 *
 * The wing (with its winglets) is one grid from the left tip to the right tip, so the
 * two wings join at the centre line. Chordwise stations run along the wing fold, so the
 * wing's own planform is used exactly, layer outlines and all. The keel is a second,
 * vertical grid below the wing root. Deflected elevators keep their panels in the wing
 * plane but take the deflected normal (the usual thin-wing treatment of camber).
 */
import { type V3, cross, sub, unit } from '../core/vec';
import { type Line2, type P2, lineThroughPolygon } from '../core/poly2';
import type { FoldedDesign } from '../fold/designs';
import { type Region, placement, regionOf, regionPieces } from '../fold/assemble';
import type { SurfaceGrid } from './lattice';

export interface GridOptions {
  spanStations: number; // per wing, root to tip (excluding winglets)
  wingletStations: number;
  chordPanels: number;
  elevatorPanels: number;
  keelStations: number;
}

export const DEFAULT_GRID: GridOptions = {
  spanStations: 10,
  wingletStations: 3,
  chordPanels: 8,
  elevatorPanels: 2,
  keelStations: 4,
};

export interface PlaneGrids {
  wing: SurfaceGrid;
  keel: SurfaceGrid;
  /** Planform reference values: wing area (both wings, flat), span, mean aerodynamic chord. */
  sRef: number;
  bRef: number;
  cRef: number;
  /** Leading-edge x of the mean aerodynamic chord in body axes. */
  xMac: number;
  keelArea: number;
  wingletArea: number;
}

/** Body axes from the geometry frame: origin at the CG, x forward, y right, z down. */
export const toBody = (p: V3, cg: V3): V3 => [p[0] - cg[0], -(p[1] - cg[1]), -(p[2] - cg[2])];

export function planeGrids(design: FoldedDesign, cg: V3, opt: GridOptions = DEFAULT_GRID): PlaneGrids {
  const pl = placement(design);
  const pieces = regionPieces(design);
  const wingPolys = pieces.filter((p) => p.region !== 'keel').map((p) => p.poly);
  const keelPolys = pieces.filter((p) => p.region === 'keel').map((p) => p.poly);
  const fold = design.bends.wingFold;
  const d = pl.foldDir;
  const nrm = pl.foldNormal;
  const lineAt = (s: number): Line2 => {
    const a = { x: fold.a.x + nrm.x * s, y: fold.a.y + nrm.y * s };
    return { a, b: { x: a.x + d.x, y: a.y + d.y } };
  };
  const interval = (polys: P2[][], line: Line2): [number, number] | null => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const poly of polys) {
      const seg = lineThroughPolygon(poly, line);
      if (!seg) continue;
      lo = Math.min(lo, seg[0]);
      hi = Math.max(hi, seg[1]);
    }
    return hi > lo ? [lo, hi] : null;
  };

  // span extent
  let sMax = 0;
  for (const poly of wingPolys)
    for (const p of poly) sMax = Math.max(sMax, (p.x - fold.a.x) * nrm.x + (p.y - fold.a.y) * nrm.y);
  const tipOff = design.bends.tipOffset;
  const sWing = tipOff ?? sMax;
  const elev = design.bends.elevator;
  const c = design.width / 2;

  // span stations: sine clustering towards the tip, with stations on the elevator cuts
  const base = (n: number, a: number, b: number, clusterEnd: boolean) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n;
      return a + (b - a) * (clusterEnd ? 0.5 * t + 0.5 * Math.sin((Math.PI / 2) * t) : t);
    });
  let st: number[];
  if (elev) {
    const hT = c - fold.a.x; // keel depth at the tail (u of the fold line at y = 0)
    const s1 = Math.max(elev.u1 - hT, 0.002);
    const s2 = Math.min(elev.u2 - hT, sWing - 0.002);
    const n = opt.spanStations;
    const n1 = Math.max(1, Math.round((n * s1) / sWing));
    const n2 = Math.max(2, Math.round((n * (s2 - s1)) / sWing));
    const n3 = Math.max(1, n - n1 - n2);
    st = [...base(n1, 0, s1, false), ...base(n2, s1, s2, false).slice(1), ...base(n3, s2, sWing, true).slice(1)];
  } else st = base(opt.spanStations, 0, sWing, true);
  const wlSt = tipOff !== null ? base(opt.wingletStations, sWing, sMax, false).slice(1) : [];
  const eps = 1e-5;
  const allS = [...st, ...wlSt].map((s, k, arr) => (k === 0 ? eps : k === arr.length - 1 ? s - eps : s));

  const hingeT = (line: Line2): number | null => {
    if (!elev) return null;
    // where the station line crosses y = hingeY
    if (Math.abs(d.y) < 1e-9) return null;
    return (elev.hingeY - line.a.y) / d.y;
  };

  const mapRegion = (s: number): Region => (tipOff !== null && s > sWing + 1e-7 ? 'winglet' : 'wing');
  const rightRows: { pts: V3[]; flat: P2[] }[] = [];
  let lastInt: [number, number] | null = null;
  for (const s of allS) {
    const line = lineAt(s < 2 * eps ? 0 : s);
    // a station on a polygon edge (a slit, the winglet fold) would miss the pieces it bounds: look both sides
    const a = interval(wingPolys, lineAt(s - 2e-6));
    const b = interval(wingPolys, lineAt(s + 2e-6));
    const iv: [number, number] | null = a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : (a ?? b ?? lastInt);
    if (!iv) continue;
    lastInt = iv;
    const [t0, t1] = iv; // t0: trailing edge end, t1: leading edge end (d points to the nose)
    const ts: number[] = [];
    const nc = opt.chordPanels;
    const th = hingeT(line);
    if (th !== null && th > t0 + 0.002 && th < t1 - 0.01 && elev) {
      const ne = opt.elevatorPanels;
      for (let j = 0; j <= nc - ne; j++) ts.push(t1 + ((th - t1) * j) / (nc - ne));
      for (let j = 1; j <= ne; j++) ts.push(th + ((t0 - th) * j) / ne);
    } else for (let j = 0; j <= nc; j++) ts.push(t1 + ((t0 - t1) * j) / nc);
    const flat = ts.map((t) => ({ x: line.a.x + d.x * t, y: line.a.y + d.y * t }));
    const region = mapRegion(s);
    rightRows.push({ flat, pts: flat.map((p) => toBody(pl.map(p, region), cg)) });
  }
  const mirror = (p: V3): V3 => [p[0], -p[1], p[2]];
  // left tip first, so i increases towards +y (right)
  const nodes: V3[][] = [
    ...rightRows
      .slice(1)
      .reverse()
      .map((r) => r.pts.map(mirror)),
    ...rightRows.map((r) => r.pts),
  ];
  const flatRows = [...rightRows.slice(1).reverse(), ...rightRows].map((r) => r.flat);
  const nsTot = nodes.length - 1;
  const half = rightRows.length - 1;

  // deflected-elevator normals
  let normals: (V3 | null)[][] | undefined;
  if (elev) {
    normals = [];
    for (let i = 0; i < nsTot; i++) {
      const row: (V3 | null)[] = [];
      for (let j = 0; j < nodes[0]!.length - 1; j++) {
        const f = flatRows;
        const ctr = {
          x: (f[i]![j]!.x + f[i + 1]![j]!.x + f[i + 1]![j + 1]!.x + f[i]![j + 1]!.x) / 4,
          y: (f[i]![j]!.y + f[i + 1]![j]!.y + f[i + 1]![j + 1]!.y + f[i]![j + 1]!.y) / 4,
        };
        if (regionOf(design, ctr) !== 'elevator') {
          row.push(null);
          continue;
        }
        const corners = [f[i]![j]!, f[i + 1]![j]!, f[i + 1]![j + 1]!, f[i]![j + 1]!].map((p) => {
          const b = toBody(pl.map(p, 'elevator'), cg);
          return i < half ? mirror(b) : b;
        });
        const nGeom = cross(sub(corners[3]!, corners[1]!), sub(corners[2]!, corners[0]!));
        row.push(unit(nGeom));
      }
      normals.push(row);
    }
  }
  const wing: SurfaceGrid = { kind: 'wing', nodes, freeFirst: true, freeLast: true, ...(normals ? { normals } : {}) };

  // keel: stations at fractions of the fuselage depth, from the bottom crease up to the wing fold
  const hT = c - fold.a.x;
  const hN = c - fold.b.x;
  const keelNodes: V3[][] = [];
  for (let k = 0; k <= opt.keelStations; k++) {
    const f = Math.min(Math.max(k / opt.keelStations, eps), 1 - eps);
    const line: Line2 = { a: { x: c - f * hT, y: 0 }, b: { x: c - f * hN, y: design.height } };
    const iv = interval(keelPolys, line);
    if (!iv) continue;
    void 0;
    const row: V3[] = [];
    for (let j = 0; j <= opt.chordPanels; j++) {
      const t = iv[1] + ((iv[0] - iv[1]) * j) / opt.chordPanels;
      // t runs from 0 at line.a to 1 at line.b
      const p = { x: line.a.x + (line.b.x - line.a.x) * t, y: line.a.y + (line.b.y - line.a.y) * t };
      row.push(toBody(pl.map(p, 'keel'), cg));
    }
    keelNodes.push(row);
  }
  // the keel's top edge is the wing root: share its nodes exactly, so the two surfaces join cleanly
  const root = nodes[half]!;
  if (keelNodes.length > 0 && root.length === keelNodes[keelNodes.length - 1]!.length)
    keelNodes[keelNodes.length - 1] = root.map((p): V3 => [p[0], p[1], p[2]]);
  const keel: SurfaceGrid = { kind: 'keel', nodes: keelNodes, freeFirst: true, freeLast: false };

  // reference values from the flat wing planform (both wings, winglets excluded)
  let sRef = 0;
  let mac = 0;
  let xMac = 0;
  for (let k = 0; k < half; k++) {
    const r0 = rightRows[k]!;
    const r1 = rightRows[k + 1]!;
    if (tipOff !== null && allS[k + 1]! > sWing + 1e-6) break;
    const c0 = Math.hypot(r0.flat[0]!.x - r0.flat.at(-1)!.x, r0.flat[0]!.y - r0.flat.at(-1)!.y);
    const c1 = Math.hypot(r1.flat[0]!.x - r1.flat.at(-1)!.x, r1.flat[0]!.y - r1.flat.at(-1)!.y);
    const ds = allS[k + 1]! - allS[k]!;
    const dA = ((c0 + c1) / 2) * ds;
    sRef += 2 * dA;
    mac += 2 * ((c0 * c0 + c1 * c1) / 2) * ds;
    xMac += 2 * ((c0 * r0.pts[0]![0] + c1 * r1.pts[0]![0]) / 2) * ds;
  }
  const cRef = mac / sRef;
  xMac /= sRef;
  let bRef = 0;
  for (const row of nodes) bRef = Math.max(bRef, 2 * Math.abs(row[0]![1]));
  const keelArea = gridArea(keel);
  const wingletArea =
    tipOff !== null ? 2 * sumArea(pieces.filter((p) => p.region === 'winglet').map((p) => p.poly)) : 0;
  return { wing, keel, sRef, bRef, cRef, xMac, keelArea, wingletArea };
}

function sumArea(polys: P2[][]): number {
  return polys.reduce((a, poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      s += p.x * q.y - q.x * p.y;
    }
    return a + Math.abs(s) / 2;
  }, 0);
}

function gridArea(g: SurfaceGrid): number {
  let a = 0;
  const P = g.nodes;
  for (let i = 0; i + 1 < P.length; i++)
    for (let j = 0; j + 1 < P[0]!.length; j++) {
      const n = cross(sub(P[i + 1]![j + 1]!, P[i]![j]!), sub(P[i]![j + 1]!, P[i + 1]![j]!));
      a += Math.hypot(n[0], n[1], n[2]) / 2;
    }
  return a;
}
export { gridArea };
