/** Wires the controls, the worker, the 3-D view, the charts and the fold guide together. */
import { detectHostDownloads, saveFile } from './downloads';
import { buildDesign, defaultParams, type DesignParams, PAPERS } from '../fold/designs';
import { assemble } from '../fold/assemble';
import { DEFAULT_LAUNCH, type Launch } from '../flight/simulate';
import type { Analysis } from '../compute';
import { analyse, bestElevator } from '../compute';
import { guideHtml, sheetSvg } from '../guide/diagram';
import { verdict, MODE_INFO } from '../explain';
import { Scene, type Camera } from '../render/scene';
import { LineChart } from './charts';
import { buildControls } from './controls';
import { scienceHtml } from './science';
import type { V3 } from '../core/vec';

const deg = 180 / Math.PI;
const $ = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel)!;
const $c = (sel: string): HTMLCanvasElement => document.querySelector<HTMLCanvasElement>(sel)!;
const $i = (sel: string): HTMLInputElement => document.querySelector<HTMLInputElement>(sel)!;
const $b = (sel: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(sel)!;

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}

class Compute {
  private worker: Worker | null = null;
  private id = 0;
  private pending = new Map<number, Pending>();
  constructor() {
    try {
      this.worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data.result);
        else p.reject(new Error(e.data.error));
      };
      this.worker.onerror = () => {
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }
  analyse(params: DesignParams, launch: Launch): Promise<Analysis> {
    if (!this.worker) return Promise.resolve(analyse(params, launch));
    return this.call({ kind: 'analyse', params, launch }) as Promise<Analysis>;
  }
  trim(params: DesignParams): Promise<ReturnType<typeof bestElevator>> {
    if (!this.worker) return Promise.resolve(bestElevator(params));
    return this.call({ kind: 'trim', params }) as Promise<ReturnType<typeof bestElevator>>;
  }
  private call(msg: object): Promise<unknown> {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ id, ...msg });
    });
  }
}

export class App {
  private params: DesignParams;
  private launch: Launch;
  private compute = new Compute();
  private scene: Scene;
  private latest = 0;
  private timer = 0;
  private result: Analysis | null = null;
  private previous: Analysis | null = null;
  private charts: Record<string, LineChart> = {};
  private refreshControls: () => void = () => {};

  constructor() {
    detectHostDownloads();
    const saved = readHash();
    this.params = saved?.params ?? defaultParams('dart');
    this.launch = saved?.launch ?? { ...DEFAULT_LAUNCH };
    this.scene = new Scene($c('#scene'));
    this.scene.onTime = (t, s) => {
      this.hud(t, s);
    };
    for (const id of ['path', 'cl', 'ld', 'cm']) this.charts[id] = new LineChart($c(`#${id}-chart`));
    this.buildControls();
    this.tabs();
    $('#throw').addEventListener('click', () => {
      this.scene.play();
    });
    const scrub = $i('#scrub');
    scrub.addEventListener('input', () => {
      this.scene.seek(Number(scrub.value) / 1000);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-cam]').forEach((x) => {
          x.setAttribute('aria-pressed', String(x === b));
        });
        this.scene.setCamera(b.dataset.cam as Camera);
      });
    });
    $('#print').addEventListener('click', () => {
      this.showTab('fold');
      if (window.self !== window.top) {
        // Embedded preview frames ignore window.print(); say so instead of doing nothing.
        this.saveNote(
          'Printing is blocked inside this preview page. Download the SVG and print it at 100 %, or run the app from its own site.',
        );
        return;
      }
      window.print();
    });
    $('#download-svg').addEventListener('click', () => {
      const svg = sheetSvg(buildDesign(this.params));
      const name = `foldwing-${this.params.design}-${this.params.paper}.svg`;
      void saveFile(name, new Blob([svg], { type: 'image/svg+xml' })).then((outcome) => {
        if (outcome === 'failed')
          this.saveNote('The download did not start. Try again, or run the app from its own site.');
      });
    });
    $('#science').innerHTML = scienceHtml();
    void this.run();
  }

  private saveNote(text: string): void {
    const n = $('#save-note');
    n.textContent = text;
    n.hidden = false;
  }

  private buildControls(): void {
    this.refreshControls = buildControls($('#controls'), this.params, this.launch, {
      design: (d) => {
        this.params = defaultParams(d, this.params.paper);
        this.buildControls();
        void this.run();
      },
      paper: (p) => {
        this.params.paper = p;
        this.params.grammage = PAPERS[p].grammage;
        this.refreshControls();
        void this.run();
      },
      params: () => {
        this.schedule();
      },
      launch: () => {
        this.schedule();
      },
      bestTrim: () => void this.bestTrim(),
    });
  }

  private async bestTrim(): Promise<void> {
    const btn = $b('#best-trim');
    btn.disabled = true;
    btn.textContent = 'Searching 0° to 25°…';
    const r = await this.compute.trim(this.params);
    btn.disabled = false;
    btn.textContent = 'Find the elevator angle for the longest glide';
    if (r) {
      this.params.elevatorAngle = r.angle;
      this.refreshControls();
      void this.run();
    } else btn.textContent = 'No elevator angle gives a steady glide: try nose weight';
  }

  private tabs(): void {
    document.querySelectorAll<HTMLButtonElement>('[role=tab]').forEach((t) => {
      t.addEventListener('click', () => {
        this.showTab(t.id.replace('tab-', ''));
      });
    });
  }

  private showTab(name: string): void {
    document.querySelectorAll<HTMLButtonElement>('[role=tab]').forEach((t) => {
      const on = t.id === `tab-${name}`;
      t.setAttribute('aria-selected', String(on));
      document.getElementById(t.getAttribute('aria-controls')!)!.hidden = !on;
    });
    Object.values(this.charts).forEach((c) => {
      c.draw();
    });
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.run(), 140);
  }

  private async run(): Promise<void> {
    const id = ++this.latest;
    writeHash(this.params, this.launch);
    $('#busy').hidden = false;
    this.renderGuide();
    try {
      const r = await this.compute.analyse(structuredClone(this.params), structuredClone(this.launch));
      if (id !== this.latest) return;
      this.previous = this.result;
      this.result = r;
      this.render(r);
    } catch (e) {
      $('#verdict').innerHTML = `<h2>Something went wrong</h2><p>${String(e)}</p>`;
    } finally {
      if (id === this.latest) $('#busy').hidden = true;
    }
  }

  private renderGuide(): void {
    const design = buildDesign(this.params);
    $('#guide').innerHTML = guideHtml(design, assemble(design));
  }

  private hud(t: number, s: { speed: number; alpha: number; pos: V3 } | null): void {
    const scrub = $i('#scrub');
    const d = this.scene.duration;
    if (d > 0 && document.activeElement !== scrub) scrub.value = String(Math.round(Math.min(t / d, 1) * 1000));
    if (!s) {
      $('#hud').innerHTML =
        'Drag to turn the plane. <span style="color:#d08a00">●</span> balance point · <span style="color:#257de0">●</span> neutral point';
      return;
    }
    const big = document.querySelector('[data-cam=side][aria-pressed=true]') ? ' · plane drawn 5× size' : '';
    $('#hud').textContent =
      `${Math.min(t, d).toFixed(2)} s · ${s.pos[0].toFixed(1)} m out · ${(-s.pos[2]).toFixed(2)} m up · ${s.speed.toFixed(1)} m/s · ${(s.alpha * deg).toFixed(0)}° angle of attack${big}`;
  }

  private render(a: Analysis): void {
    const np: V3 | null = [a.noseX - a.npFromNose, 0, a.cg[2]];
    this.scene.setPlane({ pieces: a.pieces, cg: a.cg, np });
    this.scene.setFlight(a.flight.samples);
    const v = verdict(a);
    const el = $('#verdict');
    el.className = `verdict ${v.tone}`;
    el.innerHTML = `<h2>${esc(v.headline)}</h2><ul>${v.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
    const g = a.glide;
    const stat = (k: string, val: string, sub = '') =>
      `<div class="stat"><div class="k">${k}</div><div class="v">${val}</div><div class="s">${sub}</div></div>`;
    $('#stats').innerHTML = [
      stat('Distance', `${a.flight.distance.toFixed(1)} m`, `from ${this.launch.height.toFixed(1)} m up`),
      stat('Time in the air', `${a.flight.time.toFixed(2)} s`),
      stat('Glide ratio', g ? g.glideRatio.toFixed(1) : '–', g ? 'metres forward per metre down' : 'no steady glide'),
      stat('Glide speed', g ? `${g.speed.toFixed(1)} m/s` : '–', g ? `sinking ${g.sinkRate.toFixed(2)} m/s` : ''),
      stat('Mass', `${(a.mass * 1000).toFixed(2)} g`, `wing area ${(a.sRef * 1e4).toFixed(0)} cm²`),
      stat(
        'Stall',
        `${a.alphaStall.toFixed(0)}°`,
        a.vortexShare > 0.5 ? 'vortex lift held to here' : 'edge separation',
      ),
    ].join('');
    // side view of the throw (and the previous one, dashed)
    const pathPts = (x: Analysis) =>
      x.flight.samples.map((s): [number, number] => [Math.hypot(s.pos[0], s.pos[1]), -s.pos[2]]);
    const series = [{ name: 'This throw', color: '--series-1', points: pathPts(a) }];
    if (this.previous)
      series.push({ name: 'Previous', color: '--series-2', points: pathPts(this.previous), dashed: true } as never);
    this.charts.path!.set({ series, xLabel: 'distance (m)', yLabel: 'height (m)', equal: true, yMin: 0 });
    // polars
    const pol = a.polar;
    const trim = g ? [{ x: g.alpha * deg, y: g.CL, label: 'glide' }] : [];
    this.charts.cl!.set({
      series: [
        { name: 'Lift CL', color: '--series-1', points: pol.map((p) => [p.alpha, p.CL]) },
        { name: 'Drag CD', color: '--series-2', points: pol.map((p) => [p.alpha, p.CD]) },
      ],
      xLabel: 'angle of attack (°)',
      yLabel: 'coefficient',
      markers: trim,
      zeroLine: true,
    });
    this.charts.ld!.set({
      series: [
        {
          name: 'L/D',
          color: '--series-1',
          points: pol.filter((p) => p.alpha >= 0).map((p) => [p.alpha, p.CL / p.CD]),
        },
      ],
      xLabel: 'angle of attack (°)',
      yLabel: 'lift / drag',
      markers: g ? [{ x: g.alpha * deg, y: g.glideRatio, label: 'glide' }] : [],
      zeroLine: true,
    });
    this.charts.cm!.set({
      series: [{ name: 'Cm', color: '--series-1', points: pol.map((p) => [p.alpha, p.Cm]) }],
      xLabel: 'angle of attack (°)',
      yLabel: 'Cm about the balance point',
      markers: a.glides.map((x) => ({ x: x.alpha * deg, y: 0, label: x.stable ? 'balances' : 'unstable' })),
      zeroLine: true,
      yFormat: (v) => v.toFixed(2),
    });
    this.renderModes(a);
    this.renderNumbers(a);
    this.renderBalance(a);
  }

  private renderModes(a: Analysis): void {
    const el = $('#modes');
    if (!a.modes) {
      el.innerHTML = '<p class="note">No steady glide, so there is nothing to disturb.</p>';
      return;
    }
    const rows = [...a.modes.longitudinal, ...a.modes.lateral]
      .map((m) => {
        const kind = m.period ? `${m.period.toFixed(2)} s period` : 'no oscillation';
        const t = Number.isFinite(m.halfOrDouble)
          ? `${m.stable ? 'halves' : 'doubles'} in ${m.halfOrDouble < 0.1 ? m.halfOrDouble.toFixed(3) : m.halfOrDouble.toFixed(2)} s`
          : 'neutral';
        return `<tr><td><strong>${m.name}</strong><br><span class="note">${MODE_INFO[m.name] ?? ''}</span></td><td class="num">${kind}</td><td class="num">${t}</td><td class="${m.stable ? 'ok' : 'no'}">${m.stable ? 'stable' : 'unstable'}</td></tr>`;
      })
      .join('');
    el.innerHTML = `<table><thead><tr><th>Mode</th><th>Shape</th><th>Size of a bump</th><th></th></tr></thead><tbody>${rows}</tbody></table><p class="note">From the eigenvalues of the full equations of motion, linearised about the steady glide.</p>`;
  }

  private renderNumbers(a: Analysis): void {
    const g = a.glide;
    const items: [string, string][] = [
      ['Paper', `${(a.paperMass * 1000).toFixed(2)} g`],
      ['Total mass', `${(a.mass * 1000).toFixed(2)} g`],
      ['Wingspan', `${(a.bRef * 1000).toFixed(0)} mm`],
      ['Wing area', `${(a.sRef * 1e4).toFixed(1)} cm²`],
      ['Aspect ratio', a.aspect.toFixed(2)],
      ['Mean chord', `${(a.cRef * 1000).toFixed(0)} mm`],
      ['Balance point', `${(a.cgFromNose * 1000).toFixed(0)} mm behind the nose`],
      ['Neutral point', `${(a.npFromNose * 1000).toFixed(0)} mm behind the nose`],
      ['Wing loading', `${((a.mass * 9.80665) / a.sRef).toFixed(2)} N/m²`],
      ['Stall angle', `${a.alphaStall.toFixed(1)}°`],
    ];
    if (g)
      items.push(
        ['Glide angle of attack', `${(g.alpha * deg).toFixed(2)}°`],
        ['Glide path', `${(-g.gamma * deg).toFixed(1)}° below level`],
        ['Lift coefficient', g.CL.toFixed(3)],
        ['Drag coefficient', g.CD.toFixed(4)],
        ['Static margin', `${(g.staticMargin * 100).toFixed(1)} % of the mean chord`],
        ['Reynolds number', Math.round(g.reynolds).toLocaleString('en')],
      );
    $('#numbers').innerHTML = items.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  private renderBalance(a: Analysis): void {
    // top view: x forward (up the picture), y left
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymax = 0;
    for (const p of a.pieces)
      for (const q of p.pts) {
        xmin = Math.min(xmin, q[0]);
        xmax = Math.max(xmax, q[0]);
        ymax = Math.max(ymax, Math.abs(q[1]));
      }
    const W = 360;
    const s = (W - 140) / Math.max(2 * ymax, (xmax - xmin) * 0.7);
    const Hh = (xmax - xmin) * s + 30;
    const cx = W / 2;
    const P = (x: number, y: number) => `${(cx - y * s).toFixed(1)},${(15 + (xmax - x) * s).toFixed(1)}`;
    const polys = a.pieces
      .filter((p) => p.side === 'right' || p.side === 'left')
      .map(
        (p) =>
          `<polygon points="${p.pts.map((q) => P(q[0], q[1])).join(' ')}" fill="#fff" fill-opacity="0.55" stroke="#94a3b8" stroke-width="0.6"/>`,
      )
      .join('');
    const cgY = 15 + (xmax - a.cg[0]) * s;
    const npX = a.noseX - a.npFromNose;
    const npY = 15 + (xmax - npX) * s;
    const svg = `<svg viewBox="0 0 ${W} ${Hh.toFixed(0)}" role="img" aria-label="Top view with the balance point and the neutral point">${polys}
      <line x1="${cx - 70}" y1="${cgY}" x2="${cx + 70}" y2="${cgY}" stroke="#d08a00" stroke-width="1.5"/>
      <circle cx="${cx}" cy="${cgY}" r="6" fill="#f2a600" stroke="#fff" stroke-width="2"/>
      <text x="${cx + 76}" y="${cgY + 4}" font-size="12" fill="currentColor">balance point</text>
      <line x1="${cx - 70}" y1="${npY}" x2="${cx + 70}" y2="${npY}" stroke="#257de0" stroke-width="1.5" stroke-dasharray="4 3"/>
      <circle cx="${cx}" cy="${npY}" r="6" fill="#257de0" stroke="#fff" stroke-width="2"/>
      <text x="${cx + 76}" y="${npY + 4}" font-size="12" fill="currentColor">neutral point</text>
      <text x="${cx}" y="11" font-size="11" text-anchor="middle" fill="currentColor">nose</text>
    </svg>`;
    const ok = a.npFromNose > a.cgFromNose;
    $('#balance').innerHTML =
      `${svg}<p class="note">${ok ? 'The balance point is ahead of the neutral point, so a nose-up bump makes a nose-down moment: the plane is stable in pitch.' : 'The balance point is behind the neutral point: the plane is unstable in pitch. Add nose weight.'}</p>`;
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function writeHash(params: DesignParams, launch: Launch): void {
  try {
    history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify({ p: params, l: launch }))}`);
  } catch {
    /* sandboxed frames may not allow it */
  }
}

function readHash(): { params: DesignParams; launch: Launch } | null {
  try {
    if (!location.hash) return null;
    const o = JSON.parse(decodeURIComponent(location.hash.slice(1))) as { p: DesignParams; l: Launch };
    const base = defaultParams(o.p.design, o.p.paper);
    return { params: { ...base, ...o.p }, launch: { ...DEFAULT_LAUNCH, ...o.l } };
  } catch {
    return null;
  }
}
