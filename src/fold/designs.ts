/**
 * The paper planes: real fold sequences, parameterised by the paper and a few choices.
 *
 * Each design is a list of steps. Flat steps fold the left half of the sheet with the
 * engine in flatFold.ts; the last steps fold the plane in half and bend the wings,
 * winglets and elevators out of the plane (see assemble.ts). Every crease and cut is
 * recorded on the unfolded sheet for the printable fold guide.
 */
import type { Line2, P2 } from '../core/poly2';
import { type Crease, type FoldState, applyFold, creasesAcross, creasesAlongEdge, halfSheet } from './flatFold';

export type PaperId = 'A4' | 'Letter' | 'A5';
export type DesignId = 'dart' | 'nakamura' | 'arrow';

export const PAPERS: Record<PaperId, { label: string; width: number; height: number; grammage: number }> = {
  A4: { label: 'A4 (210 × 297 mm)', width: 0.21, height: 0.297, grammage: 80 },
  Letter: { label: 'US Letter (8.5 × 11 in)', width: 0.2159, height: 0.2794, grammage: 75 },
  A5: { label: 'A5 (148 × 210 mm)', width: 0.148, height: 0.21, grammage: 80 },
};

export const DESIGNS: Record<DesignId, { label: string; blurb: string }> = {
  dart: {
    label: 'Classic dart',
    blurb: 'The plane most people learn first: two corner folds make a sharp, narrow delta wing. Fast and straight.',
  },
  nakamura: {
    label: 'Nakamura lock',
    blurb:
      'A blunt-nosed glider whose nose is locked by a small triangle. The extra layers put the balance well forward, so it glides slowly and far.',
  },
  arrow: {
    label: 'Simple arrow',
    blurb:
      'The dart without its second fold: a wider 45° delta wing, slower and floatier, with less paper in the nose.',
  },
};

export interface DesignParams {
  design: DesignId;
  paper: PaperId;
  /** g/m^2 */
  grammage: number;
  /** Fuselage (keel) depth at the nose and tail ends of the wing fold, m. */
  keelNose: number;
  keelTail: number;
  /** Wing dihedral, degrees (tips up is positive). */
  dihedral: number;
  /** Winglet height, m (0 = no winglets), and how far they are bent up from the wing, degrees. */
  wingletHeight: number;
  wingletAngle: number;
  /** Elevator: trailing-edge flaps between two short cuts, bent up by `elevatorAngle` degrees. */
  elevatorAngle: number;
  elevatorChord: number;
  /** Elevator span limits, measured outward from the wing fold, m. */
  elevatorInner: number;
  elevatorOuter: number;
  /** Extra nose weight (e.g. a paper clip), grams, and its distance back from the nose, m. */
  noseWeight: number;
  noseWeightAt: number;
  /** Nakamura lock: how far above the bottom edge the folded-down point ends, m. */
  pointDrop: number;
}

export function defaultParams(design: DesignId = 'dart', paper: PaperId = 'A4'): DesignParams {
  return {
    design,
    paper,
    grammage: PAPERS[paper].grammage,
    keelNose: 0.025,
    keelTail: 0.025,
    dihedral: 5,
    wingletHeight: 0,
    wingletAngle: 90,
    elevatorAngle: design === 'nakamura' ? 5 : design === 'arrow' ? 4 : 10,
    elevatorChord: 0.015,
    elevatorInner: 0.02,
    elevatorOuter: 0.06,
    // the simple arrow's balance is too far back to glide without a paper clip on the nose
    noseWeight: design === 'arrow' ? 2 : 0,
    noseWeightAt: 0.03,
    pointDrop: 0.0254,
  };
}

export type StepKind = 'crease' | 'flat' | 'half' | 'wing' | 'winglet' | 'elevator';

export interface Step {
  n: number;
  kind: StepKind;
  title: string;
  text: string;
  /** The fold line in the coordinates of the state before the step (for diagrams). */
  line?: Line2;
  /** The paper that moves lies on the left of the line. */
  moveLeft?: boolean;
  /** The half-sheet after this step (flat steps), or the final flat half for 3-D steps. */
  state: FoldState;
}

export interface Bends {
  /** Wing fold in folded-half coordinates, from the tail end to the nose end. The wing is on its left. */
  wingFold: Line2;
  dihedral: number;
  /** Winglet fold: distance outward from the wing fold, or null. */
  tipOffset: number | null;
  wingletAngle: number;
  elevator: { hingeY: number; u1: number; u2: number; angle: number } | null;
}

export interface FoldedDesign {
  params: DesignParams;
  width: number;
  height: number;
  steps: Step[];
  /** The left half after all flat folds. */
  flat: FoldState;
  bends: Bends;
  /** Every crease and cut on the left half of the sheet (sheet coordinates). */
  creases: Crease[];
  /** Problems with the chosen parameters, in plain words. */
  warnings: string[];
}

const L = (ax: number, ay: number, bx: number, by: number): Line2 => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });

export function buildDesign(params: DesignParams): FoldedDesign {
  const paper = PAPERS[params.paper];
  const W = paper.width;
  const H = paper.height;
  const c = W / 2; // centre line
  const warnings: string[] = [];
  const steps: Step[] = [];
  let s = halfSheet(W, H);
  let n = 1;

  const centre = L(c, 0, c, H);
  // the centre crease is recorded with the fold in half (its final direction differs under flipped flaps)
  steps.push({
    n: n++,
    kind: 'crease',
    title: 'Crease the centre',
    text: 'Fold the sheet in half the long way with the printed side outside, crease it firmly and open it flat again, printed side up.',
    line: centre,
    state: s,
  });

  const flat = (
    title: string,
    text: string,
    line: Line2,
    opts: { tag?: string; select?: (tags: string[]) => boolean } = {},
  ) => {
    const step = n++;
    s = applyFold(s, {
      line,
      moveLeft: true,
      kind: 'valley',
      step,
      ...(opts.tag ? { tag: opts.tag } : {}),
      ...(opts.select ? { select: (f) => opts.select!(f.tags) } : {}),
    });
    steps.push({ n: step, kind: 'flat', title, text, line, moveLeft: true, state: s });
  };

  // Both designs start by folding the top corners to the centre line (45° folds).
  const cornerY = H - c;
  flat(
    'Fold the top corners in',
    'Fold each top corner down so its top edge lies along the centre crease. The two folds meet at the top in a point.',
    L(0, cornerY, c, H),
    { tag: 'flap1' },
  );

  if (params.design === 'dart') {
    const y2 = H - c / Math.tan((22.5 * Math.PI) / 180);
    if (y2 < 0) warnings.push('This sheet is too wide for the second fold.');
    flat(
      'Fold the edges in again',
      'Fold each new slanted edge to the centre crease again, making a long narrow point.',
      L(0, Math.max(y2, 0), c, H),
      { tag: 'flap2' },
    );
  } else if (params.design === 'nakamura') {
    const yf = (H + params.pointDrop) / 2;
    flat(
      'Fold the point down',
      `Fold the top point down so its tip is ${mm(params.pointDrop)} from the bottom edge. The crease runs straight across.`,
      L(0, yf, c, yf),
      { tag: 'nose' },
    );
    const ym = yf - c;
    if (ym < params.pointDrop + 0.005)
      warnings.push('The folded-down point ends too high to lock: make the drop smaller.');
    flat(
      'Fold the new corners in',
      'Fold the two new top corners to the centre crease. They meet a little above the tip of the folded-down point.',
      L(0, ym, c, yf),
      { tag: 'flap2' },
    );
    flat(
      'Lock with the small triangle',
      'Fold the small triangle that sticks out below the corners up over them. It holds the flaps down.',
      L(c, ym, 0, ym),
      { tag: 'lock', select: (tags) => tags.includes('nose') },
    );
  }

  // Fold in half: a mountain fold on the printed side along the centre.
  const halfStep = n++;
  const onCentre = (a: P2, b: P2) => Math.abs(a.x - c) < 1e-7 && Math.abs(b.x - c) < 1e-7;
  const halfCreases = creasesAlongEdge(s, centre, 'mountain', halfStep, onCentre);
  s = { ...s, creases: [...s.creases, ...halfCreases] };
  steps.push({
    n: halfStep,
    kind: 'half',
    title: 'Fold in half',
    text: 'Fold the plane in half backwards along the centre crease, so the flaps stay on the outside.',
    line: centre,
    state: s,
  });

  // Wing folds (in folded-half coordinates; u = c - x is the height above the bottom crease).
  const hN = clamp(params.keelNose, 0.005, c - 0.01);
  const hT = clamp(params.keelTail, 0.005, c - 0.01);
  const wingFold = L(c - hT, 0, c - hN, H);
  const wingStep = n++;
  s = { ...s, creases: [...s.creases, ...creasesAcross(s, wingFold, 'valley', wingStep)] };
  steps.push({
    n: wingStep,
    kind: 'wing',
    title: 'Fold the wings down',
    text:
      Math.abs(hN - hT) < 1e-4
        ? `Fold each wing down along a line ${mm(hT)} above the bottom crease, parallel to it. Open the wings so they rise ${params.dihedral}° above level.`
        : `Fold each wing down along a line ${mm(hN)} above the bottom crease at the nose and ${mm(hT)} at the tail. Open the wings so they rise ${params.dihedral}° above level.`,
    line: wingFold,
    state: s,
  });

  // the outward unit normal of the wing fold (left of the directed line)
  const dx = wingFold.b.x - wingFold.a.x;
  const dy = wingFold.b.y - wingFold.a.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;

  let tipOffset: number | null = null;
  if (params.wingletHeight > 0.002) {
    const span = maxOffset(s, wingFold);
    tipOffset = span - params.wingletHeight;
    if (tipOffset < 0.02) {
      warnings.push('The winglets are taller than the wings are wide; they were left off.');
      tipOffset = null;
    } else {
      const tip = L(
        wingFold.a.x + nx * tipOffset,
        wingFold.a.y + ny * tipOffset,
        wingFold.b.x + nx * tipOffset,
        wingFold.b.y + ny * tipOffset,
      );
      const st = n++;
      s = { ...s, creases: [...s.creases, ...creasesAcross(s, tip, 'mountain', st)] };
      steps.push({
        n: st,
        kind: 'winglet',
        title: 'Fold up the wingtips',
        text: `Fold the outer ${mm(params.wingletHeight)} of each wing straight up, parallel to the wing fold.`,
        line: tip,
        state: s,
      });
    }
  }

  let elevator: Bends['elevator'] = null;
  if (Math.abs(params.elevatorAngle) > 0.01 && params.elevatorChord > 0.002) {
    const u1 = Math.max(params.elevatorInner, 0.003) + hT;
    const u2Max = tipOffset !== null ? hT + tipOffset - 0.003 : c - 0.003;
    const u2 = Math.min(params.elevatorOuter + hT, u2Max);
    if (u2 - u1 < 0.005) warnings.push('The elevators are too narrow to cut; they were left off.');
    else {
      const hingeY = params.elevatorChord;
      elevator = { hingeY, u1, u2, angle: params.elevatorAngle };
      const st = n++;
      const below = (p: P2) => p.y <= hingeY + 1e-9;
      const cuts = [
        ...creasesAcross(s, L(c - u1, 0, c - u1, H), 'cut', st, below),
        ...creasesAcross(s, L(c - u2, 0, c - u2, H), 'cut', st, below),
      ];
      const inSpan = (p: P2) => c - p.x >= u1 - 1e-9 && c - p.x <= u2 + 1e-9;
      const hinge = creasesAcross(
        s,
        L(0, hingeY, c, hingeY),
        params.elevatorAngle > 0 ? 'mountain' : 'valley',
        st,
        inSpan,
      );
      s = { ...s, creases: [...s.creases, ...cuts, ...hinge] };
      steps.push({
        n: st,
        kind: 'elevator',
        title: params.elevatorAngle > 0 ? 'Cut and bend up the elevators' : 'Cut and bend down the flaps',
        text: `Cut two slits ${mm(hingeY)} long into the back edge of each wing, ${mm(u1 - hT)} and ${mm(u2 - hT)} out from the wing fold. Bend the flap between them ${params.elevatorAngle > 0 ? 'up' : 'down'} by ${Math.abs(params.elevatorAngle)}°.`,
        line: L(c - u2, hingeY, c - u1, hingeY),
        state: s,
      });
    }
  }

  return {
    params,
    width: W,
    height: H,
    steps,
    flat: s,
    bends: { wingFold, dihedral: params.dihedral, tipOffset, wingletAngle: params.wingletAngle, elevator },
    creases: s.creases,
    warnings,
  };
}

/** The furthest any paper lies outward of the wing fold (the wing's semi-span). */
export function maxOffset(s: FoldState, line: Line2): number {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const len = Math.hypot(dx, dy);
  let best = 0;
  for (const f of s.facets)
    for (const p0 of f.poly) {
      const p = { x: f.m[0] * p0.x + f.m[1] * p0.y + f.m[4], y: f.m[2] * p0.x + f.m[3] * p0.y + f.m[5] };
      const d = (dx * (p.y - line.a.y) - dy * (p.x - line.a.x)) / len;
      best = Math.max(best, d);
    }
  return best;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mm = (m: number): string => `${(m * 1000).toFixed(m * 1000 < 10 ? 1 : 0)} mm`;
