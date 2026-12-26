/** Plain-words verdicts on a design and a throw. */
import type { Analysis } from './compute';
import type { Mode } from './flight/modes';

const deg = 180 / Math.PI;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;

export interface Verdict {
  headline: string;
  tone: 'good' | 'warn' | 'bad';
  points: string[];
}

export function verdict(a: Analysis): Verdict {
  const points: string[] = [];
  const f = a.flight;
  const g = a.glide;
  const marginCm = a.npFromNose - a.cgFromNose;
  let tone: Verdict['tone'] = 'good';
  const outcomeWords: Record<string, string> = {
    glide: 'glides',
    dive: 'dives into the floor',
    stall: 'climbs, stalls and mushes down',
    loop: 'loops',
    tumble: 'tumbles',
    spiral: 'rolls off into a spiral',
    timeout: 'is still flying after 20 s',
  };
  const headline = `This throw ${outcomeWords[f.outcome] ?? 'flies'}: ${f.distance.toFixed(1)} m in ${f.time.toFixed(1)} s.`;
  if (f.outcome !== 'glide') tone = 'warn';
  if (!g) {
    tone = 'bad';
    if (marginCm <= 0)
      points.push(
        `The balance point is ${cm(-marginCm)} behind the neutral point, so the plane is unstable in pitch: any nose-up push grows. Add nose weight or fold more paper into the nose.`,
      );
    else
      points.push(
        'There is no steady glide: with this much nose weight and elevator the plane only balances with no lift, so it dives. Bend the elevators up more.',
      );
  } else {
    if (g.stalled) {
      tone = tone === 'good' ? 'warn' : tone;
      points.push(
        `It settles at ${(g.alpha * deg).toFixed(0)}° angle of attack, past the stall: it sinks steeply (${g.sinkRate.toFixed(1)} m/s). Less elevator, or a little nose weight, gives a faster, flatter glide.`,
      );
    } else
      points.push(
        `Steady glide: ${g.speed.toFixed(1)} m/s at ${(g.alpha * deg).toFixed(1)}° angle of attack, ${g.glideRatio.toFixed(1)} m forward for every metre down.`,
      );
    points.push(
      `The balance point is ${cm(marginCm)} ahead of the neutral point (static margin ${(g.staticMargin * 100).toFixed(0)} % of the mean chord)${g.staticMargin < 0.05 ? ', which is only just stable: it will be twitchy' : g.staticMargin > 0.3 ? ', which is very stable but needs a lot of elevator' : ''}.`,
    );
  }
  if (a.modes) {
    const bad = [...a.modes.longitudinal, ...a.modes.lateral].filter((m) => !m.stable && m.halfOrDouble < 3);
    for (const m of bad) points.push(modeWarning(m));
  }
  for (const w of a.warnings) points.push(w);
  return { headline, tone, points };
}

export function modeWarning(m: Mode): string {
  const t = m.halfOrDouble.toFixed(1);
  switch (m.name) {
    case 'spiral':
      return `Spiral mode unstable: a small bank doubles every ${t} s, so it slowly curves and spirals down. More dihedral helps.`;
    case 'Dutch roll':
      return `Dutch roll unstable: a side-to-side wobble that doubles every ${t} s. Winglets (fins at the tips) help stop it.`;
    case 'phugoid':
      return `Phugoid unstable: the gentle swoop up and down grows, doubling every ${t} s.`;
    case 'short period':
      return `Pitch oscillation unstable: it doubles every ${t} s.`;
    default:
      return `The ${m.name} mode is unstable (doubles every ${t} s).`;
  }
}

export const MODE_INFO: Record<string, string> = {
  'short period': 'the quick nod in pitch after a bump',
  phugoid: 'the slow swoop: climb, slow down, dive, speed up',
  pitch: 'a non-oscillating pitch response',
  heave: 'a non-oscillating speed or height response',
  roll: 'how fast a roll stops on its own',
  spiral: 'whether a small bank grows into a spiral',
  'Dutch roll': 'the side-to-side wobble of the nose',
};
