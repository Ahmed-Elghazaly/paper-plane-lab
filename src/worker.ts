/// <reference lib="webworker" />
import { analyse, bestElevator } from './compute';
import type { DesignParams } from './fold/designs';
import type { Launch } from './flight/simulate';

export type Request =
  | { id: number; kind: 'analyse'; params: DesignParams; launch: Launch }
  | { id: number; kind: 'trim'; params: DesignParams };

self.onmessage = (ev: MessageEvent<Request>) => {
  const req = ev.data;
  try {
    if (req.kind === 'analyse') self.postMessage({ id: req.id, ok: true, result: analyse(req.params, req.launch) });
    else self.postMessage({ id: req.id, ok: true, result: bestElevator(req.params) });
  } catch (e) {
    self.postMessage({ id: req.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
