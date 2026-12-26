/** Control panel: design presets, sliders and the launch settings. */
import { DESIGNS, PAPERS, type DesignId, type DesignParams, type PaperId } from '../fold/designs';
import type { Launch } from '../flight/simulate';

type Getter<T> = (s: T) => number;
type Setter<T> = (s: T, v: number) => void;

export interface Slider<T> {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  /** Shown value = stored value * scale (e.g. metres to millimetres). */
  scale?: number;
  get: Getter<T>;
  set: Setter<T>;
  only?: DesignId[];
}

const mm = 1000;
export const SHAPE: Slider<DesignParams>[] = [
  {
    id: 'grammage',
    label: 'Paper weight',
    min: 50,
    max: 160,
    step: 5,
    unit: 'g/m²',
    get: (p) => p.grammage,
    set: (p, v) => (p.grammage = v),
  },
  {
    id: 'pointDrop',
    label: 'Point folded down to',
    min: 10,
    max: 50,
    step: 1,
    unit: 'mm from bottom',
    scale: mm,
    get: (p) => p.pointDrop,
    set: (p, v) => (p.pointDrop = v),
    only: ['nakamura'],
  },
  {
    id: 'keelNose',
    label: 'Fuselage depth at the nose',
    min: 8,
    max: 45,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.keelNose,
    set: (p, v) => (p.keelNose = v),
  },
  {
    id: 'keelTail',
    label: 'Fuselage depth at the tail',
    min: 8,
    max: 45,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.keelTail,
    set: (p, v) => (p.keelTail = v),
  },
  {
    id: 'dihedral',
    label: 'Dihedral (wings tilted up)',
    min: -10,
    max: 25,
    step: 1,
    unit: '°',
    get: (p) => p.dihedral,
    set: (p, v) => (p.dihedral = v),
  },
  {
    id: 'wingletHeight',
    label: 'Winglets',
    min: 0,
    max: 30,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.wingletHeight,
    set: (p, v) => (p.wingletHeight = v),
  },
  {
    id: 'wingletAngle',
    label: 'Winglet angle',
    min: 30,
    max: 90,
    step: 5,
    unit: '°',
    get: (p) => p.wingletAngle,
    set: (p, v) => (p.wingletAngle = v),
  },
];
export const TRIM: Slider<DesignParams>[] = [
  {
    id: 'elevatorAngle',
    label: 'Elevators bent up',
    min: -10,
    max: 30,
    step: 1,
    unit: '°',
    get: (p) => p.elevatorAngle,
    set: (p, v) => (p.elevatorAngle = v),
  },
  {
    id: 'elevatorChord',
    label: 'Elevator depth (slit length)',
    min: 5,
    max: 40,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.elevatorChord,
    set: (p, v) => (p.elevatorChord = v),
  },
  {
    id: 'elevatorInner',
    label: 'Inner slit, from the wing fold',
    min: 3,
    max: 60,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.elevatorInner,
    set: (p, v) => (p.elevatorInner = v),
  },
  {
    id: 'elevatorOuter',
    label: 'Outer slit, from the wing fold',
    min: 10,
    max: 95,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.elevatorOuter,
    set: (p, v) => (p.elevatorOuter = v),
  },
  {
    id: 'noseWeight',
    label: 'Nose weight (paper clip)',
    min: 0,
    max: 4,
    step: 0.1,
    unit: 'g',
    get: (p) => p.noseWeight,
    set: (p, v) => (p.noseWeight = v),
  },
  {
    id: 'noseWeightAt',
    label: 'Clip position, back from the nose',
    min: 5,
    max: 100,
    step: 1,
    unit: 'mm',
    scale: mm,
    get: (p) => p.noseWeightAt,
    set: (p, v) => (p.noseWeightAt = v),
  },
];
export const LAUNCH: Slider<Launch>[] = [
  {
    id: 'speed',
    label: 'Throw speed',
    min: 1.5,
    max: 15,
    step: 0.1,
    unit: 'm/s',
    get: (l) => l.speed,
    set: (l, v) => (l.speed = v),
  },
  {
    id: 'angle',
    label: 'Throw angle',
    min: -20,
    max: 45,
    step: 1,
    unit: '°',
    get: (l) => l.angle,
    set: (l, v) => (l.angle = v),
  },
  {
    id: 'noseUp',
    label: 'Nose up at release',
    min: -10,
    max: 25,
    step: 1,
    unit: '°',
    get: (l) => l.noseUp,
    set: (l, v) => (l.noseUp = v),
  },
  {
    id: 'height',
    label: 'Release height',
    min: 0.3,
    max: 4,
    step: 0.1,
    unit: 'm',
    get: (l) => l.height,
    set: (l, v) => (l.height = v),
  },
  {
    id: 'bank',
    label: 'Wings tilted at release',
    min: -30,
    max: 30,
    step: 1,
    unit: '°',
    get: (l) => l.bank,
    set: (l, v) => (l.bank = v),
  },
  {
    id: 'headWind',
    label: 'Head wind',
    min: -3,
    max: 3,
    step: 0.1,
    unit: 'm/s',
    get: (l) => l.headWind,
    set: (l, v) => (l.headWind = v),
  },
];

const ICONS: Record<DesignId, string> = {
  dart: '<svg viewBox="0 0 52 34"><path d="M50 17 L4 4 L10 17 L4 30 Z" fill="currentColor" opacity=".85"/></svg>',
  nakamura:
    '<svg viewBox="0 0 52 34"><path d="M44 17 L34 8 L4 3 L8 17 L4 31 L34 26 Z" fill="currentColor" opacity=".85"/></svg>',
  arrow:
    '<svg viewBox="0 0 52 34"><path d="M48 17 L10 2 L4 2 L6 17 L4 32 L10 32 Z" fill="currentColor" opacity=".85"/></svg>',
};

export interface ControlHandlers {
  design: (d: DesignId) => void;
  paper: (p: PaperId) => void;
  params: () => void;
  launch: () => void;
  bestTrim: () => void;
}

export function buildControls(root: HTMLElement, params: DesignParams, launch: Launch, h: ControlHandlers): () => void {
  root.innerHTML = '';
  const section = (title: string) => {
    const el = document.createElement('h2');
    el.textContent = title;
    root.appendChild(el);
  };
  section('Design');
  const designs = document.createElement('div');
  designs.className = 'designs';
  for (const id of Object.keys(DESIGNS) as DesignId[]) {
    const b = document.createElement('button');
    b.dataset.design = id;
    b.setAttribute('aria-pressed', String(params.design === id));
    b.innerHTML = `${ICONS[id]}<span>${DESIGNS[id].label}</span>`;
    b.addEventListener('click', () => {
      h.design(id);
    });
    designs.appendChild(b);
  }
  root.appendChild(designs);
  const blurb = document.createElement('p');
  blurb.className = 'blurb';
  blurb.textContent = DESIGNS[params.design].blurb;
  root.appendChild(blurb);
  const paperRow = document.createElement('div');
  paperRow.className = 'row';
  paperRow.innerHTML = `<label for="paper">Paper</label><span class="val"></span>`;
  const sel = document.createElement('select');
  sel.id = 'paper';
  for (const id of Object.keys(PAPERS) as PaperId[]) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = PAPERS[id].label;
    o.selected = params.paper === id;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => {
    h.paper(sel.value as PaperId);
  });
  paperRow.appendChild(sel);
  root.appendChild(paperRow);

  const updaters: (() => void)[] = [];
  const addSliders = <T>(list: Slider<T>[], target: T, onChange: () => void) => {
    for (const s of list) {
      if (s.only && !s.only.includes(params.design)) continue;
      const row = document.createElement('div');
      row.className = 'row';
      const id = `c-${s.id}`;
      const sc = s.scale ?? 1;
      row.innerHTML = `<label for="${id}">${s.label}</label><span class="val"></span><input id="${id}" type="range" min="${s.min}" max="${s.max}" step="${s.step}">`;
      const input = row.querySelector('input')!;
      const val = row.querySelector('.val')!;
      const show = () => {
        const v = s.get(target) * sc;
        input.value = String(v);
        const digits = s.step < 1 ? (s.step < 0.1 ? 2 : 1) : 0;
        val.textContent = `${v.toFixed(digits)} ${s.unit.split(' ')[0]}`;
      };
      input.addEventListener('input', () => {
        s.set(target, Number(input.value) / sc);
        show();
        onChange();
      });
      show();
      updaters.push(show);
      root.appendChild(row);
    }
  };
  section('Shape');
  addSliders(SHAPE, params, h.params);
  section('Trim and balance');
  addSliders(TRIM, params, h.params);
  const best = document.createElement('button');
  best.className = 'small-btn';
  best.id = 'best-trim';
  best.textContent = 'Find the elevator angle for the longest glide';
  best.addEventListener('click', h.bestTrim);
  root.appendChild(best);
  section('Throw');
  addSliders(LAUNCH, launch, h.launch);
  return () => {
    updaters.forEach((u) => {
      u();
    });
  };
}
