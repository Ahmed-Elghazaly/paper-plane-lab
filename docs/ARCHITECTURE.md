# Architecture

```
src/
  core/        vectors, 2-D polygons and affine maps, LU and QR eigenvalues
  fold/        flatFold (the folding engine), designs (the fold sequences), assemble (3-D, mass properties)
  aero/        biotSavart, lattice (vortex rings, unit solutions), kj (direct Kutta–Joukowski),
               model (quadratic forms, suction analogy, friction, stall), addedMass, fromDesign (grids)
  flight/      dynamics (6-DOF, quaternions, RK4), trim (glides), modes (eigenvalues), simulate (a throw)
  guide/       diagram (SVG sheet and step diagrams)
  validation/  checks against measurements, flatPlate (Li et al.'s gliders), results.json
  render/      scene (three.js: paper, floor, flight path, cameras)
  ui/          App, controls, charts, science page
  plane.ts     design parameters -> folded design -> mass, grids, aero model, added mass
  compute.ts   one analysis: glides, modes, a throw, the polar (pure, runs in the worker)
  worker.ts    Web Worker wrapper
  explain.ts   plain-words verdicts
```

## Data flow

1. A slider changes `DesignParams` or `Launch`. The page waits 140 ms for more changes, then writes both into the URL hash (so a link reproduces the plane) and posts them to the worker.
2. The worker runs `analyse`: build the plane (about 0.3 s, most of it the two added-mass solves), find the glides and modes, throw it, sample the polar. The result is plain data.
3. The page draws the plane and the path in three.js, the verdict, the stats and the charts. The fold guide is rebuilt on the main thread, which takes a few milliseconds.

If the worker cannot start, the page runs the same code on the main thread.

## Why these choices

- **No physics libraries.** The lattice, the eigenvalue solver and the integrator are small and written for this problem, so every step can be tested against theory.
- **Quadratic forms.** The potential-flow forces are exactly quadratic in the motion, so precomputing them makes a 6-DOF throw (about 10,000 force evaluations) take about 0.1 s without approximation.
- **three.js** for the 3-D view only; the charts are 200 lines of canvas.
- **TypeScript strict** with `noUncheckedIndexedAccess`; ESLint's strict type-checked rules.

## The preview page

`npm run build:artifact` writes `dist-artifact/` for an embedded, sandboxed preview frame: relative paths and no page CSP of its own (the host applies its own). There the SVG is saved through the host's `downloads` capability when it is offered (`src/ui/downloads.ts`), and the Print button explains that printing is blocked in the frame, since frames ignore `window.print()`.
