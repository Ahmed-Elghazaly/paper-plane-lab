/** Small canvas line charts with a hover crosshair and tooltip, drawn in the page's colours. */

export interface Series {
  name: string;
  color: string; // CSS variable name, e.g. '--series-1'
  points: [number, number][];
  dashed?: boolean;
}

export interface ChartSpec {
  series: Series[];
  xLabel: string;
  yLabel: string;
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
  /** Points to mark, e.g. a trim point. */
  markers?: { x: number; y: number; label: string }[];
  zeroLine?: boolean;
  /** Keep the x and y scales equal (for a side view of a path). */
  equal?: boolean;
  yMin?: number;
  yMax?: number;
}

const css = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim() || '#888';

function niceTicks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo || 1;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step)
    out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export class LineChart {
  private spec: ChartSpec | null = null;
  private hover: number | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private box = { l: 52, r: 12, t: 26, b: 34, w: 0, h: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => {
      this.draw();
    }).observe(canvas);
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.hover = e.clientX - r.left;
      this.draw();
    });
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw();
    });
  }

  set(spec: ChartSpec): void {
    this.spec = spec;
    this.draw();
  }

  draw(): void {
    const { canvas, ctx } = this;
    const spec = this.spec;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (W === 0 || H === 0) return;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!spec) return;
    const text = css(canvas, '--text');
    const text2 = css(canvas, '--text-2');
    const grid = css(canvas, '--grid');
    const surface = css(canvas, '--surface');
    const b = this.box;
    b.w = W - b.l - b.r;
    b.h = H - b.t - b.b;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const s of spec.series)
      for (const [x, y] of s.points) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    if (!Number.isFinite(x0)) return;
    if (spec.yMin !== undefined) y0 = Math.min(y0, spec.yMin);
    if (spec.yMax !== undefined) y1 = Math.max(y1, spec.yMax);
    if (spec.zeroLine) {
      y0 = Math.min(y0, 0);
      y1 = Math.max(y1, 0);
    }
    const padY = (y1 - y0) * 0.06 || 0.1;
    y0 -= padY;
    y1 += padY;
    if (spec.equal) {
      // same metres per pixel on both axes
      const ppm = Math.min(b.w / (x1 - x0 || 1), b.h / (y1 - y0 || 1));
      x1 = x0 + b.w / ppm;
      y1 = y0 + b.h / ppm;
    }

    const X = (v: number) => b.l + ((v - x0) / (x1 - x0)) * b.w;
    const Y = (v: number) => b.t + b.h - ((v - y0) / (y1 - y0)) * b.h;
    ctx.font = '12px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = grid;
    ctx.fillStyle = text2;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yf = spec.yFormat ?? ((v: number) => String(+v.toFixed(3)));
    const xf = spec.xFormat ?? ((v: number) => String(+v.toFixed(2)));
    for (const v of niceTicks(y0, y1, 5)) {
      ctx.beginPath();
      ctx.moveTo(b.l, Y(v));
      ctx.lineTo(b.l + b.w, Y(v));
      ctx.stroke();
      ctx.fillText(yf(v), b.l - 6, Y(v));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const v of niceTicks(x0, x1, 6)) {
      ctx.beginPath();
      ctx.moveTo(X(v), b.t);
      ctx.lineTo(X(v), b.t + b.h);
      ctx.stroke();
      ctx.fillText(xf(v), X(v), b.t + b.h + 6);
    }
    if (spec.zeroLine) {
      ctx.strokeStyle = text2;
      ctx.beginPath();
      ctx.moveTo(b.l, Y(0));
      ctx.lineTo(b.l + b.w, Y(0));
      ctx.stroke();
    }
    ctx.fillStyle = text2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(spec.yLabel, 4, 4);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(spec.xLabel, W - 4, H - 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.l, b.t, b.w, b.h);
    ctx.clip();
    for (const s of spec.series) {
      ctx.strokeStyle = css(canvas, s.color);
      ctx.lineWidth = 2;
      ctx.setLineDash(s.dashed ? [5, 4] : []);
      ctx.beginPath();
      let started = false;
      for (const [x, y] of s.points) {
        if (!Number.isFinite(y)) {
          started = false;
          continue;
        }
        if (!started) ctx.moveTo(X(x), Y(y));
        else ctx.lineTo(X(x), Y(y));
        started = true;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const m of spec.markers ?? []) {
      ctx.fillStyle = text;
      ctx.strokeStyle = surface;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(X(m.x), Y(m.y), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(m.label, X(m.x) + 8, Y(m.y) - 4);
    }
    ctx.restore();
    // legend
    if (spec.series.length > 1) {
      ctx.font = '12px system-ui, sans-serif';
      const total = spec.series.reduce((acc, s) => acc + 30 + ctx.measureText(s.name).width + 12, 0);
      let lx = Math.max(b.l + 120, W - 8 - total);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const s of spec.series) {
        ctx.strokeStyle = css(canvas, s.color);
        ctx.lineWidth = 2;
        ctx.setLineDash(s.dashed ? [5, 4] : []);
        ctx.beginPath();
        ctx.moveTo(lx, 12);
        ctx.lineTo(lx + 18, 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = text;
        ctx.fillText(s.name, lx + 22, 12);
        lx += 30 + ctx.measureText(s.name).width + 12;
      }
    }
    // hover crosshair + tooltip
    if (this.hover !== null && this.hover >= b.l && this.hover <= b.l + b.w) {
      const xv = x0 + ((this.hover - b.l) / b.w) * (x1 - x0);
      ctx.strokeStyle = text2;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(this.hover, b.t);
      ctx.lineTo(this.hover, b.t + b.h);
      ctx.stroke();
      const lines: string[] = [`${spec.xLabel.split(' (')[0]} ${xf(xv)}`];
      for (const s of spec.series) {
        const y = interp(s.points, xv);
        if (y === null) continue;
        lines.push(`${s.name}: ${yf(y)}`);
        ctx.fillStyle = css(canvas, s.color);
        ctx.beginPath();
        ctx.arc(X(xv), Y(y), 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = '12px system-ui, sans-serif';
      const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
      const th = lines.length * 16 + 8;
      let tx = this.hover + 10;
      if (tx + tw > W - 4) tx = this.hover - 10 - tw;
      ctx.fillStyle = surface;
      ctx.strokeStyle = grid;
      ctx.beginPath();
      ctx.roundRect(tx, b.t + 4, tw, th, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((l, i) => {
        ctx.fillText(l, tx + 7, b.t + 9 + i * 16);
      });
    }
  }
}

function interp(pts: [number, number][], x: number): number | null {
  // the points need not be sorted (a path can curve back); use the nearest segment crossing in x
  for (let i = 1; i < pts.length; i++) {
    const [xa, ya] = pts[i - 1]!;
    const [xb, yb] = pts[i]!;
    if ((x >= xa && x <= xb) || (x <= xa && x >= xb)) {
      if (xb === xa) return ya;
      return ya + ((yb - ya) * (x - xa)) / (xb - xa);
    }
  }
  return null;
}
