# Foldwing · paper plane lab

**Fold a paper plane on screen, throw it through real air, and print its fold lines at actual size.** Pick a design and a sheet, move the folds, add winglets, bend the elevators or clip a paper clip to the nose, and Foldwing folds the paper, works out where the plane balances, solves the airflow over its wings, and flies it in 3-D. It tells you whether it will glide, stall or dive and why, and the guide it prints is the same fold sequence the physics flew.

![The classic dart from A4 gliding 9.1 m from a 1.8 m throw at 6 m/s, seen from behind, with its path, landing point and flight stats](docs/images/hero.jpg)

The aerodynamics are not a lookup table. The folded wing is solved with a vortex lattice, corrected for paper's sharp edges with Polhamus's vortex-lift analogy, given laminar skin friction, a measured post-stall plate force and the added mass of the air it drags along, then flown in six degrees of freedom. The model is checked against **23 published numbers**: the A4 dart that Ng et al. measured (span 0.160 m against 0.16 m, mass 4.99 g against about 5 g, lift-to-drag 5.6 against 5.05 ± 1.0 from 50 flights), the paper plate gliders of Li et al. (glides with the centre of mass 0.23 to 0.27 chords ahead of centre, against 0.22 to 0.29 measured), wind-tunnel flat plates and exact theory. **17 agree, 4 differ and 2 are calibration points**, and the differences are shown, not hidden.

|                                                                                                                                       |                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ![The folded dart up close, with its centre of mass (yellow) ahead of its neutral point (blue)](docs/images/plane.jpg)                | ![The airflow page: balance diagram, flight modes, lift, drag, lift-to-drag and pitching moment against angle](docs/images/airflow.jpg) |
| ![The fold guide: the sheet at actual size with numbered valley and mountain folds, then each step drawn](docs/images/fold-guide.jpg) | ![The science page: every validation check with its source and result](docs/images/science.jpg)                                         |

**Try it:** [live site](https://ahmed-elghazaly.github.io/paper-plane-lab/) · run it locally (below) · or deploy your own copy to GitHub Pages with the included workflow.

---

## Contents

- [What you can do](#what-you-can-do)
- [The designs](#the-designs)
- [Quick start](#quick-start)
- [How the physics works, in one minute](#how-the-physics-works-in-one-minute)
- [How we know it is right](#how-we-know-it-is-right)
- [Engineering highlights](#engineering-highlights)
- [Tech stack and why](#tech-stack-and-why)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Testing](#testing)
- [Browser support](#browser-support)
- [Accessibility](#accessibility)
- [Limitations](#limitations)
- [Licence](#licence)

## What you can do

- **Design.** Choose A4, US Letter or A5 at its real weight, then set where the point folds down to, the fuselage depth at the nose and the tail (a slanted wing fold gives the wing real incidence), dihedral, winglets and their angle, elevator slits and how far they are bent up, and a paper clip on the nose. The designer warns about folds that will not work on real paper.
- **Fly.** Set the throw speed, angle, nose-up attitude, bank, release height and a head or tail wind. Watch the flight in 3-D from a chase camera, from the side, or from the plane itself; scrub through it; compare it with the previous throw on a height-against-distance chart.
- **Understand.** Get a plain-words verdict (glides, climbs and stalls, dives, loops, tumbles, spirals off), the glide angle and speed, the static margin, and the five flight modes with their periods and whether each grows or dies away. The airflow page shows where the centre of mass sits against the neutral point and plots lift, drag, lift-to-drag and pitching moment against angle of attack.
- **Find the trim.** One button finds the elevator angle that gives the longest steady glide.
- **Print.** The fold page draws the sheet at actual size, with every valley fold, mountain fold and cut numbered by the step that makes it and a 50 mm bar to check the scale, then a diagram for each step. Print it, or download it as SVG.
- **Share.** The whole design and throw live in the address, so a link reproduces the plane.

## The designs

| Design            | Folds                                                                                                                       | Default trim (A4, 80 g/m²)                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Dart**          | corners to the centre, the slanted edges to the centre again, in half, wings down                                           | 10° of elevator: glides at 7.2° and 4.6 m/s, glide ratio 4.1; 9.1 m from a 1.8 m, 6 m/s throw |
| **Nakamura lock** | corners to the centre, point down to 1 in from the bottom, corners to the centre, the lock triangle up, in half, wings down | 5° of elevator: glides at 9.6° and 4.0 m/s, glide ratio 4.3; about 12.5 m from the same throw |
| **Arrow**         | corners to the centre, in half, wings down                                                                                  | needs a 2 g paper clip on the nose to balance; with it, about 9.1 m                           |

## Quick start

```bash
nvm use            # Node 22 (any Node ≥ 20.19 works)
npm install
npm run dev        # open the printed localhost address
```

`npm run build` writes a static site to `dist/` (no server needed: it runs from any folder or a GitHub Pages site).

## How the physics works, in one minute

1. **Fold.** Only half the sheet is folded, as layers with their own maps and stacking order. A fold cuts every layer that crosses the line, reflects the moving part and stacks it. Every crease is mapped back to the flat sheet, which is what the guide prints.
2. **Stand it up.** The folded half becomes the right side of the fuselage; the wings, winglets and elevators turn about their fold lines. Mass and inertia come exactly from the paper's triangles plus the clip.
3. **Air.** A vortex lattice over the wing and the keel gives the attached flow. Paper's sharp edges lose the leading-edge suction a rounded wing would have, and the separated vortices give it back as lift (Polhamus's analogy, swept edges and wing tips). Laminar friction, a measured flat-plate force past the stall and the added mass of the air complete it.
4. **Fly.** Six degrees of freedom, quaternions, fourth-order Runge–Kutta at 1 ms. Steady glides are the angles where the pitching moment vanishes; the flight modes are the eigenvalues of the linearised motion.

Every step, with its equations and sources, is in [docs/PHYSICS.md](docs/PHYSICS.md). The fold guide is described in [docs/FOLDING.md](docs/FOLDING.md).

## How we know it is right

The full table, with sources, is in [docs/ACCURACY.md](docs/ACCURACY.md) and on the app's Science page. Highlights:

| Check                                                                              | Measured or exact                   | Model                             |
| ---------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------- |
| A4 dart: span, wing area, sweep, mass (Ng et al. 2009)                             | 0.16 m, 0.023 m², 67°, about 5 g    | 0.160 m, 0.0224 m², 67.5°, 4.99 g |
| A4 dart: angle of attack and lift-to-drag at the flight-test lift coefficient 0.17 | about 5°, 5.05 ± 1.0                | 5.2°, 5.6                         |
| Paper plate gliders: centre of mass that glides (Li et al. 2022)                   | 0.22 to 0.29 chords ahead of centre | 0.23 to 0.27                      |
| Paper plate gliders: where they start to dive                                      | 0.30                                | 0.28                              |
| Flat plates, aspect ratio 3 and 6: span efficiency (Pelletier & Mueller)           | 0.34, 0.22                          | 0.36, 0.23                        |
| Flat plates, aspect ratio 2 to 5: maximum lift (Ananda et al. 2015)                | 0.55 to 0.70                        | 0.54 to 0.59                      |
| Slender delta: vortex-lift constant (Polhamus)                                     | → π                                 | 3.03                              |
| Disc face-on: added mass (Lamb)                                                    | 8/3 ρa³                             | 2.679 ρa³                         |

Where it **differs**: the plate gliders' best glide ratio (5.6 against 3 to 4, because they fly at Re ≈ 5,000), their bounding and tumbling (the model parachutes instead: it has no unsteady wake), span efficiency at aspect ratio 2 (0.43 against 0.39) and minimum drag (laminar friction only, against thicker wind-tunnel plates). Two numbers are **calibrations**, not tests: the dart's 30° stall and a flat plate's 10° stall set the two stall criteria.

What has **not** been checked: a real throw of these exact folds, the guide printed on a real printer, and the app on real phones, Safari or Firefox.

## Engineering highlights

- **One source of truth.** The crease pattern on the printout, the 3-D plane and the aerodynamic grid all come from the same fold sequence, so the plane you print is the plane that flew.
- **Exact where it can be.** Fold geometry, area and mass are exact to round-off (tested); the lattice forces are stored as exact quadratic forms in the motion, so a 6-DOF throw of 10,000 steps takes about 0.1 s with no approximation.
- **Bugs found by the physics.** Coincident keel and wing vortices once gave a side force twice the plane's weight from a tiny sideslip; a smooth vortex core and matched grids fixed it, and tests now check the lateral derivatives.
- **Everything in a worker.** Each change is analysed off the main thread in about half a second, with a main-thread fallback.
- **Honest validation.** `npm run validate` recomputes every check and rewrites the accuracy tables; tests fail if a check that agrees stops agreeing.
- **Strict TypeScript**, ESLint's strict type-checked rules, Prettier, 59 unit tests with coverage thresholds and 9 Playwright browser tests in CI.

## Tech stack and why

| Tool                                            | Why                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| TypeScript (strict, `noUncheckedIndexedAccess`) | the physics is index-heavy; unchecked indices are where it would break                               |
| Vite                                            | fast dev server, a static build, workers out of the box                                              |
| three.js                                        | the 3-D view only (paper, path, cameras)                                                             |
| Vitest, Playwright                              | unit tests for the physics, browser tests for the page and the print size                            |
| No physics libraries                            | the lattice, eigenvalue solver and integrator are small, written for this, and tested against theory |

The architecture is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project layout

```
src/core        vectors, polygons, linear algebra and eigenvalues
src/fold        folding engine, the designs, 3-D assembly and mass properties
src/aero        vortex lattice, Kutta–Joukowski forces, the aerodynamic model, added mass
src/flight      6-DOF dynamics, trim, flight modes, a throw
src/guide       the printable fold guide (SVG)
src/validation  checks against published measurements
src/render      three.js scene
src/ui          page, controls, charts, science page
tests/          unit tests          e2e/      Playwright tests
scripts/        validate.ts (accuracy tables), screenshots.ts (README images)
docs/           physics, folding, accuracy, architecture
```

## Scripts

| Command                  | What it does                                                     |
| ------------------------ | ---------------------------------------------------------------- |
| `npm run dev`            | development server                                               |
| `npm run build`          | type-check and build to `dist/`                                  |
| `npm run build:artifact` | build for an embedded preview page (`dist-artifact/`)            |
| `npm run check`          | types, lint, formatting and unit tests with coverage             |
| `npm run test:e2e`       | build, then run the browser tests                                |
| `npm run validate`       | recompute every validation check and rewrite the accuracy tables |
| `npm run screenshots`    | regenerate the README images                                     |

## Testing

`npm test` runs 59 unit tests: the folding engine (area, crease positions against hand calculations, the Nakamura lock's 1-inch point), mass properties, the lattice against lifting-surface theory and symmetry, Polhamus's constant, added mass of a disc, trim and modes, time-step convergence of a throw, and every validation check. `npm run test:e2e` runs 9 browser tests, including one that prints the guide and measures the sheet at 210 × 297 mm. To use a Chromium you already have, set `CHROMIUM_PATH`.

## Browser support

Current Chromium-based browsers, desktop and phone-sized screens, are tested. Firefox and Safari should work (the app uses WebGL, module workers and standard CSS) but have not been tested.

## Accessibility

- Every control is a labelled native slider, select or button, usable from the keyboard.
- The views are tabs with ARIA roles; the flight verdict and stats are live text, and the charts have text labels and the numbers beside them.
- Light and dark themes follow the system setting.

## Limitations

- Paper is rigid in the model. Real wings curl, flutter and relax, and every real throw is slightly asymmetric, so treat distances as what a perfect fold and throw would give.
- Aerodynamics are quasi-steady plus added mass. Tumbling and fluttering, which need unsteady wakes, are not reproduced.
- The stall is calibrated at two points; Reynolds-number effects on it and laminar separation bubbles are not modelled.
- Friction is laminar flat-plate friction; the folded nose's thickness and pressure drag are ignored, so drag is probably a little low.

## Licence

MIT, see [LICENSE](LICENSE). Third-party code and the published data the model is checked against are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
