/**
 * The fold guide as SVG: the full sheet at actual size with every crease and cut,
 * and a small diagram for each step. Pure string output, so it can be printed,
 * downloaded or tested.
 *
 * Conventions follow origami diagrams (Yoshizawa–Randlett): a valley fold is a dashed
 * line (the paper folds towards you), a mountain fold a dash-dot line (away from you).
 */
import type { P2 } from '../core/poly2';
import { clipHalfPlane, polygonArea, polygonCentroid, reflect } from '../core/poly2';
import { type FoldedDesign, type Step, PAPERS, DESIGNS } from '../fold/designs';
import { type Facet, foldedPoly } from '../fold/flatFold';
import type { V3 } from '../core/vec';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

export const LINE_STYLE = {
  valley: { stroke: '#2563c9', dash: '4 2.2', width: 0.6 },
  mountain: { stroke: '#c2410c', dash: '4 1.4 0.8 1.4 0.8 1.4', width: 0.6 },
  cut: { stroke: '#b91c1c', dash: '', width: 0.7 },
} as const;

/** The whole sheet at 1:1 (units: mm), printed side up. */
export function sheetSvg(design: FoldedDesign, opts: { title?: boolean } = {}): string {
  const W = design.width * 1000;
  const H = design.height * 1000;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f2(W)}mm" height="${f2(H)}mm" viewBox="0 0 ${f2(W)} ${f2(H)}" font-family="system-ui, sans-serif">`,
  );
  parts.push(`<rect x="0" y="0" width="${f2(W)}" height="${f2(H)}" fill="#fff" stroke="#999" stroke-width="0.2"/>`);
  const toSvg = (p: P2, mirror: boolean): P2 => ({ x: (mirror ? design.width - p.x : p.x) * 1000, y: H - p.y * 1000 });
  // one label per step and side: at the midpoint of that step's longest crease segment
  const labels = new Map<string, { len: number; at: P2; kind: string }>();
  const centre = design.width / 2;
  for (const mirror of [false, true]) {
    for (const c of design.creases) {
      const onCentre = Math.abs(c.a.x - centre) < 1e-7 && Math.abs(c.b.x - centre) < 1e-7;
      if (mirror && onCentre) continue;
      const a = toSvg(c.a, mirror);
      const b = toSvg(c.b, mirror);
      const st = LINE_STYLE[c.kind];
      parts.push(
        `<line x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''} stroke-linecap="round"/>`,
      );
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const key = `${c.step}-${mirror ? 'R' : 'L'}${onCentre ? 'C' : ''}`;
      const prev = labels.get(key);
      if (!prev || len > prev.len)
        labels.set(key, { len, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, kind: c.kind });
    }
  }
  for (const [key, l] of labels) {
    const step = key.split('-')[0]!;
    const col = LINE_STYLE[l.kind as keyof typeof LINE_STYLE].stroke;
    parts.push(
      `<g><circle cx="${f2(l.at.x)}" cy="${f2(l.at.y)}" r="3.2" fill="#fff" stroke="${col}" stroke-width="0.5"/><text x="${f2(l.at.x)}" y="${f2(l.at.y + 1.25)}" font-size="3.6" text-anchor="middle" fill="${col}" font-weight="600">${step}</text></g>`,
    );
  }
  if (opts.title !== false) {
    // a 50 mm scale bar along the left edge and a one-line key along the right edge
    const y0 = H / 2 - 25;
    parts.push(
      `<g stroke="#111" stroke-width="0.4"><line x1="2.5" y1="${f2(y0)}" x2="2.5" y2="${f2(y0 + 50)}"/><line x1="1" y1="${f2(y0)}" x2="4" y2="${f2(y0)}"/><line x1="1" y1="${f2(y0 + 50)}" x2="4" y2="${f2(y0 + 50)}"/></g>`,
      `<text transform="translate(6.2 ${f2(y0 + 25)}) rotate(-90)" font-size="2.6" text-anchor="middle" fill="#444">50 mm: print at 100 %</text>`,
    );
    const p = design.params;
    const key = `${DESIGNS[p.design].label} · ${PAPERS[p.paper].label} · blue dashes: valley (fold towards you) · red dash-dots: mountain (fold away) · solid red: cut · numbers: steps`;
    parts.push(
      `<text transform="translate(${f2(W - 2.6)} ${f2(H / 2)}) rotate(90)" font-size="2.4" text-anchor="middle" fill="#555">${esc(key)}</text>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

/** The folded half drawn as the full (mirrored) shape, flat, with the layers shaded. */
function flatShape(facets: Facet[], width: number, scale: number, ox: number, oy: number, height: number): string {
  const out: string[] = [];
  const sorted = [...facets].sort((a, b) => a.z - b.z);
  for (const mirror of [false, true]) {
    for (const f of sorted) {
      const pts = foldedPoly(f).map(
        (p) => `${f2(ox + (mirror ? width - p.x : p.x) * scale)},${f2(oy + (height - p.y) * scale)}`,
      );
      out.push(
        `<polygon points="${pts.join(' ')}" fill="${f.flipped ? '#eef2f7' : '#ffffff'}" stroke="#8a94a6" stroke-width="0.8" stroke-linejoin="round"/>`,
      );
    }
  }
  return out.join('');
}

function arrowPath(a: P2, b: P2): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const cx = mx - dy * 0.35;
  const cy = my + dx * 0.35;
  return `M${f2(a.x)},${f2(a.y)} Q${f2(cx)},${f2(cy)} ${f2(b.x)},${f2(b.y)}`;
}

const ARROW_DEFS =
  '<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#334155"/></marker></defs>';

/** Diagram for one step (units: px). `prev` is the state before the step. */
export function stepSvg(
  design: FoldedDesign,
  step: Step,
  prev: Step | null,
  pieces3d?: { pts: V3[]; region: string }[],
): string {
  const size = 220;
  const W = design.width;
  const H = design.height;
  const pad = 10;
  const parts: string[] = [];
  const open = (w: number, h: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(step.title)}">${ARROW_DEFS}`;
  const before = prev?.state ?? step.state;
  if (step.kind === 'crease' || step.kind === 'flat' || step.kind === 'half') {
    const scale = (size - 2 * pad) / H;
    const w = W * scale + 2 * pad;
    parts.push(open(Math.round(w), size));
    parts.push(flatShape(before.facets, W, scale, pad, pad, H));
    const line = step.line!;
    const kind = step.kind === 'flat' ? 'valley' : 'mountain';
    const st = LINE_STYLE[kind];
    for (const mirror of step.kind === 'flat' ? [false, true] : [false]) {
      const map = (p: P2) => ({ x: pad + (mirror ? W - p.x : p.x) * scale, y: pad + (H - p.y) * scale });
      // the fold line, clipped to the paper's extent
      const ext = extendToBox(line, W, H);
      const a = map(ext[0]);
      const b = map(ext[1]);
      parts.push(
        `<line x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}" stroke="${st.stroke}" stroke-width="1.6" stroke-dasharray="${kind === 'valley' ? '6 3' : '6 2 1.5 2 1.5 2'}"/>`,
      );
      if (step.kind === 'flat') {
        // arrow from the moving paper to where it lands
        const moving = before.facets
          .map((f) => clipHalfPlane(foldedPoly(f), line, true))
          .filter((p) => p.length >= 3 && Math.abs(polygonArea(p)) > 1e-9);
        if (moving.length) {
          let ax = 0;
          let ay = 0;
          let at = 0;
          for (const poly of moving) {
            const c = polygonCentroid(poly);
            const ar = Math.abs(polygonArea(poly));
            ax += c.x * ar;
            ay += c.y * ar;
            at += ar;
          }
          const c = { x: ax / at, y: ay / at };
          const r = reflect(line, c);
          const p0 = map({ x: c.x + (r.x - c.x) * 0.15, y: c.y + (r.y - c.y) * 0.15 });
          const p1 = map({ x: c.x + (r.x - c.x) * 0.85, y: c.y + (r.y - c.y) * 0.85 });
          parts.push(
            `<path d="${arrowPath(p0, p1)}" fill="none" stroke="#334155" stroke-width="1.4" marker-end="url(#ah)"/>`,
          );
        }
      }
    }
    parts.push('</svg>');
    return parts.join('');
  }
  // 3-D steps: a side view of the folded half, plus a front view of the finished plane
  const scale = (size - 2 * pad) / H;
  const sideH = (W / 2) * scale + 2 * pad;
  const frontW = 120;
  const w = H * scale + 2 * pad + frontW;
  const h = Math.max(sideH, 110);
  parts.push(open(Math.round(w), Math.round(h)));
  const side = (p: P2) => ({ x: pad + p.y * scale, y: pad + p.x * scale });
  // the folded half seen from the side: x of the half becomes height (centre crease at the bottom)
  const sorted = [...step.state.facets].sort((a, b) => a.z - b.z);
  for (const f of sorted) {
    const pts = foldedPoly(f).map((p) => {
      const q = side({ x: p.x - 0, y: p.y });
      return `${f2(q.x)},${f2(sideH - (q.y - pad) - pad)}`;
    });
    parts.push(
      `<polygon points="${pts.join(' ')}" fill="${f.flipped ? '#eef2f7' : '#ffffff'}" stroke="#8a94a6" stroke-width="0.8"/>`,
    );
  }
  if (step.line) {
    const ext = extendToBox(step.line, W, H);
    const pa = side(ext[0]);
    const pb = side(ext[1]);
    const kind = step.kind === 'wing' ? 'valley' : 'mountain';
    const st = LINE_STYLE[step.kind === 'elevator' ? 'mountain' : kind];
    parts.push(
      `<line x1="${f2(pa.x)}" y1="${f2(sideH - (pa.y - pad) - pad)}" x2="${f2(pb.x)}" y2="${f2(sideH - (pb.y - pad) - pad)}" stroke="${st.stroke}" stroke-width="1.6" stroke-dasharray="6 3"/>`,
    );
  }
  if (pieces3d && step.kind === 'elevator') {
    // top view of the finished plane, elevators highlighted
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymax = 0;
    for (const p of pieces3d)
      for (const q of p.pts) {
        xmin = Math.min(xmin, q[0]);
        xmax = Math.max(xmax, q[0]);
        ymax = Math.max(ymax, Math.abs(q[1]));
      }
    const ts = (frontW - 10) / (2 * ymax);
    const cx = H * scale + 2 * pad + frontW / 2;
    for (const p of pieces3d.filter((x) => x.region !== 'keel')) {
      const pts = p.pts.map((q) => `${f2(cx - q[1] * ts)},${f2(pad + (xmax - q[0]) * ts)}`);
      parts.push(
        `<polygon points="${pts.join(' ')}" fill="${p.region === 'elevator' ? '#fde68a' : '#fff'}" stroke="#475569" stroke-width="0.6" stroke-linejoin="round"/>`,
      );
    }
    parts.push(
      `<text x="${f2(cx)}" y="${f2(h - 4)}" font-size="9" text-anchor="middle" fill="#64748b">from above</text>`,
    );
  } else if (pieces3d) {
    // front view: looking from the nose, y to the left of the picture is the plane's right
    let ymax = 0;
    let zmax = 0;
    for (const p of pieces3d)
      for (const q of p.pts) {
        ymax = Math.max(ymax, Math.abs(q[1]));
        zmax = Math.max(zmax, q[2]);
      }
    const fs = (frontW - 20) / (2 * ymax);
    const cx = H * scale + 2 * pad + frontW / 2;
    const base = h / 2 + (zmax * fs) / 2;
    for (const p of pieces3d) {
      const pts = p.pts.map((q) => `${f2(cx - q[1] * fs)},${f2(base - q[2] * fs)}`);
      parts.push(
        `<polygon points="${pts.join(' ')}" fill="#fff" stroke="#475569" stroke-width="0.7" stroke-linejoin="round"/>`,
      );
    }
    parts.push(
      `<text x="${f2(cx)}" y="${f2(h - 4)}" font-size="9" text-anchor="middle" fill="#64748b">from the front</text>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

/** The two points where a line leaves the sheet's bounding box. */
function extendToBox(line: { a: P2; b: P2 }, W: number, H: number): [P2, P2] {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const ts: number[] = [];
  const push = (t: number) => {
    const x = line.a.x + dx * t;
    const y = line.a.y + dy * t;
    if (x >= -1e-9 && x <= W / 2 + 1e-9 && y >= -1e-9 && y <= H + 1e-9) ts.push(t);
  };
  if (Math.abs(dx) > 1e-12) {
    push((0 - line.a.x) / dx);
    push((W / 2 - line.a.x) / dx);
  }
  if (Math.abs(dy) > 1e-12) {
    push((0 - line.a.y) / dy);
    push((H - line.a.y) / dy);
  }
  if (ts.length < 2) return [line.a, line.b];
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  return [
    { x: line.a.x + dx * t0, y: line.a.y + dy * t0 },
    { x: line.a.x + dx * t1, y: line.a.y + dy * t1 },
  ];
}

/** A printable page: the sheet at actual size, then the numbered steps. */
export function guideHtml(design: FoldedDesign, pieces3d: { pts: V3[]; region: string }[]): string {
  const steps = design.steps
    .map((st, i) => {
      const prev = i > 0 ? design.steps[i - 1]! : null;
      const svg = stepSvg(
        design,
        st,
        prev,
        st.kind === 'wing' || st.kind === 'winglet' || st.kind === 'elevator' ? pieces3d : undefined,
      );
      return `<li class="step"><div class="step-fig">${svg}</div><div class="step-text"><h3><span class="n">${st.n}</span>${esc(st.title)}</h3><p>${esc(st.text)}</p></div></li>`;
    })
    .join('');
  return `<section class="sheet-page"><div class="sheet-wrap">${sheetSvg(design)}</div></section><section class="steps-page"><ol class="steps">${steps}</ol></section>`;
}
