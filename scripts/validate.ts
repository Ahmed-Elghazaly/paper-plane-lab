/**
 * Runs every comparison in src/validation/checks.ts and writes the results into
 * src/validation/results.json (shown in the app) and the table in docs/ACCURACY.md.
 * Run with `npm run validate`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { runChecks } from '../src/validation/checks';
import { plateMode } from '../src/validation/checks';

const checks = runChecks();
const rows = checks.map((c) => ({
  what: c.what,
  source: c.source,
  measured: c.measured,
  model: c.model,
  pass: c.kind === 'calibration' ? null : c.pass,
  kind: c.kind,
}));
writeFileSync(
  'src/validation/results.json',
  JSON.stringify({ generated: new Date().toISOString().slice(0, 10), rows }, null, 2) + '\n',
);

const table = [
  '| Check | Measured or exact | Model | Result | Source |',
  '| --- | --- | --- | --- | --- |',
  ...checks.map(
    (c) =>
      `| ${c.what} | ${c.measured} | ${c.model} | ${c.kind === 'calibration' ? 'calibration point' : c.pass ? 'agrees' : '**differs**'} | ${c.source} |`,
  ),
].join('\n');

const plate = [
  '| Centre of mass ahead of centre (chords) | Model | Angle of attack | Glide ratio |',
  '| --- | --- | --- | --- |',
  ...[0.08, 0.14, 0.18, 0.2, 0.22, 0.24, 0.26, 0.27, 0.28, 0.3].map((k) => {
    const m = plateMode(k);
    return `| ${k.toFixed(2)} | ${m.mode} | ${m.mode === 'dive' ? '0°' : `${((m.alpha * 180) / Math.PI).toFixed(1)}°`} | ${m.mode === 'dive' ? '–' : m.glideRatio.toFixed(2)} |`;
  }),
].join('\n');

const path = 'docs/ACCURACY.md';
let doc = readFileSync(path, 'utf8');
const put = (name: string, body: string) => {
  const re = new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?(<!-- ${name}:end -->)`);
  doc = doc.replace(re, `$1\n${body}\n$2`);
};
put('table', table);
put('plate', plate);
writeFileSync(path, doc);
const failed = checks.filter((c) => c.pass === false).length;
console.log(
  `${checks.length} checks: ${checks.filter((c) => c.pass).length} agree, ${failed} differ, ${checks.filter((c) => c.pass === null).length} calibration points`,
);
