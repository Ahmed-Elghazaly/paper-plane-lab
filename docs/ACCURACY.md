# Accuracy and validation

Every number on this page is computed by `src/validation/checks.ts`. `npm run validate` regenerates the tables (and the copy shown in the app), and the unit tests in `tests/app-logic.test.ts` fail if a check that agrees stops agreeing. Checks that differ are kept and shown: they mark where the model stops being right.

The sources were read from their published text. Where a paper gives a number only in a figure, it is not used; that left out the full lift curves of Pelletier & Mueller, Torres & Mueller, Wentz & Kohlman and Polhamus, which are only in figures.

## All checks

<!-- table:start -->

| Check                                                                                  | Measured or exact                 | Model            | Result            | Source                                                               |
| -------------------------------------------------------------------------------------- | --------------------------------- | ---------------- | ----------------- | -------------------------------------------------------------------- |
| Dart on A4: wingspan                                                                   | 0.16 m                            | 0.160 m          | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart on A4: wing area                                                                  | 0.023 m²                          | 0.0224 m²        | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart on A4: aspect ratio                                                               | 1.1                               | 1.14             | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart on A4: leading-edge sweep                                                         | 67°                               | 67.5°            | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart on A4: mass                                                                       | about 5 g                         | 4.99 g           | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart: angle of attack at the flight-test lift coefficient (CL 0.17)                    | about 5°                          | 5.2°             | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Dart: lift-to-drag ratio at CL 0.17, 4.9 m/s                                           | 5.05 ± 1.0                        | 5.62             | agrees            | Ng, Kng, Pey & Schlüter, AIAA 2009-3958, 50 flights                  |
| Dart: stall angle (water tunnel, Re 91,000)                                            | about 30°                         | 30.0°            | calibration point | Ng, Kng, Pey & Schlüter, AIAA 2009-3958                              |
| Paper plate glider: centre of mass beyond which it dives (chords ahead of centre)      | 0.30                              | 0.28             | agrees            | Li, Goodwill, Wang & Ristroph, J. Fluid Mech. 937 A6 (2022)          |
| Paper plate glider: range of centre of mass that glides steadily                       | 0.22 to 0.29                      | 0.23 to 0.27     | agrees            | Li, Goodwill, Wang & Ristroph, J. Fluid Mech. 937 A6 (2022)          |
| Paper plate glider: best glide ratio (Re about 5,000)                                  | 3 to 4                            | 5.6              | **differs**       | Li, Goodwill, Wang & Ristroph, J. Fluid Mech. 937 A6 (2022)          |
| Paper plate glider, centre of mass 0.14 and 0.08: motion                               | bounding, tumbling                | parachute at 27° | **differs**       | Li, Goodwill, Wang & Ristroph, J. Fluid Mech. 937 A6 (2022)          |
| Flat plate, aspect ratio 2: span efficiency e at Re 140,000                            | 0.39                              | 0.43             | **differs**       | Pelletier & Mueller (2000), as quoted by Ananda et al.               |
| Flat plate, aspect ratio 3: span efficiency e at Re 140,000                            | 0.34                              | 0.36             | agrees            | Pelletier & Mueller (2000), as quoted by Ananda et al.               |
| Flat plate, aspect ratio 6: span efficiency e at Re 140,000                            | 0.22                              | 0.23             | agrees            | Pelletier & Mueller (2000), as quoted by Ananda et al.               |
| Flat plates, aspect ratio 2 to 5: aerodynamic centre at low angles (fraction of chord) | 0.20 to 0.27                      | 0.24 to 0.25     | agrees            | Ananda, Sukumar & Selig, Aerosp. Sci. Technol. 42 (2015)             |
| Flat plate, aspect ratio 3, Re 60,000: stall angle                                     | about 10°                         | 10.0°            | calibration point | Ananda, Sukumar & Selig, Aerosp. Sci. Technol. 42 (2015)             |
| Flat plates, aspect ratio 2 to 5: maximum lift coefficient                             | 0.55 to 0.70                      | 0.54 to 0.59     | agrees            | Ananda, Sukumar & Selig, Aerosp. Sci. Technol. 42 (2015)             |
| Flat plate, aspect ratio 3: minimum drag, Re 60,000 to 160,000                         | 0.01 to 0.02 (4.3 % thick plates) | 0.0066 to 0.0108 | **differs**       | Ananda, Sukumar & Selig, Aerosp. Sci. Technol. 42 (2015)             |
| Elliptic wing, aspect ratio 8: lift slope (per radian)                                 | 5.027                             | 4.835            | agrees            | Exact or classical theory: Prandtl lifting line, 2π/(1 + 2/A)        |
| Slender delta, aspect ratio 0.25: lift slope (per radian)                              | 0.393                             | 0.377            | agrees            | Exact or classical theory: R. T. Jones slender-wing theory, πA/2     |
| Delta wing, aspect ratio 0.5: vortex-lift constant Kv                                  | ≈ 3.14 to 3.2                     | 3.03             | agrees            | Exact or classical theory: Polhamus (1966), Kv → π for slender wings |
| Circular disc moving face-on: added mass (ρ a³)                                        | 2.667                             | 2.679            | agrees            | Exact or classical theory: Lamb, Hydrodynamics §108, 8/3             |

<!-- table:end -->

## The measured paper dart

Ng, Kng, Pey & Schlüter ("On the Aerodynamics of Paper Airplanes", AIAA 2009-3958) folded the classic dart from A4 and give its span (0.16 m), wing area (0.023 m²), aspect ratio (1.1), sweep (67°) and mass (about 5 g). The fold engine, given only the A4 sheet and a 25 mm fuselage, produces 0.160 m, 0.0224 m², 1.14, 67.5° and 4.99 g.

They threw five planes ten times each, timing the flights and measuring the distances, and report a mean flight speed of 4.90 m/s, a lift-to-drag ratio of 5.05 (standard deviation 1.0, from the distance over the launch height) and a lift coefficient of 0.17, which they associate with about 5° angle of attack. At CL 0.17 the model's dart is at 5.2° with L/D 5.6, within one standard deviation. Their L/D includes the energy of the throw, so it is an estimate. In the model, trimming the dart to fly at that lift coefficient costs some of the L/D (the up-elevator pushes down): the default dart, trimmed by 10° of elevator, glides at 7.2° and 4.6 m/s with L/D 4.1.

Their water-tunnel model stalled at about 30°. That number is a **calibration point** for the vortex-breakdown stall, not a test.

## The paper plate gliders

Li, Goodwill, Wang & Ristroph ("Centre of mass location, flight modes, stability and dynamic modelling of gliders", J. Fluid Mech. 937, A6, 2022) flew bare rectangular paper plates (15 cm × 5 cm, 0.59 g) with weights moving the centre of mass. They found steady gliding only with the centre of mass 0.22 to 0.29 chords ahead of the plate's centre, diving beyond 0.30, bounding at 0.14 and tumbling at 0.08, with the best glide ratio between 3 and 4.

`src/validation/flatPlate.ts` builds the same plate, with the extra mass at the leading edge, and the model's verdict for each centre of mass is:

<!-- plate:start -->

| Centre of mass ahead of centre (chords) | Model     | Angle of attack | Glide ratio |
| --------------------------------------- | --------- | --------------- | ----------- |
| 0.08                                    | parachute | 54.0°           | 0.70        |
| 0.14                                    | parachute | 27.0°           | 1.73        |
| 0.18                                    | parachute | 14.2°           | 2.89        |
| 0.20                                    | parachute | 13.4°           | 3.15        |
| 0.22                                    | parachute | 12.3°           | 3.50        |
| 0.24                                    | glide     | 10.5°           | 4.13        |
| 0.26                                    | glide     | 4.2°            | 5.63        |
| 0.27                                    | glide     | 1.1°            | 3.26        |
| 0.28                                    | dive      | 0°              | –           |
| 0.30                                    | dive      | 0°              | –           |

<!-- plate:end -->

The window (0.23 to 0.27) and the dive threshold (0.28) agree to within 0.03 chord. Two things differ, and both are outside what the model is for. Its glide ratio, 5.6, is too high: these plates fly at a Reynolds number of about 5,000, where real lift slopes fall and drag rises beyond laminar friction. And with the mass near the centre it parachutes down at a steady high angle instead of bounding or tumbling, because it has no rotational lift or wake memory.

## Flat-plate wings in the wind tunnel

Ananda, Sukumar & Selig ("Measured aerodynamic characteristics of wings at low Reynolds numbers", Aerosp. Sci. Technol. 42, 2015) measured flat-plate wings of aspect ratio 2 to 5 at Re 60,000 to 160,000, and quote Pelletier & Mueller's span efficiencies.

- **Span efficiency.** With the leading-edge suction lost, a flat plate's drag rises as `CL tan α`, so its span efficiency is low. Fitted the same way (`CD = CDmin + CL²/(π e A)` for CL up to 0.5), the model gives 0.43, 0.36 and 0.23 for aspect ratios 2, 3 and 6 against Pelletier & Mueller's 0.39, 0.34 and 0.22. Aspect ratio 2 is 0.04 high.
- **Aerodynamic centre** at low angles: 0.24 to 0.25 chord, inside the measured 0.20 to 0.27.
- **Stall.** The section lift limit for unswept edges is **calibrated** so aspect ratio 3 at Re 60,000 stalls at 10°. With that, the maximum lift for aspect ratios 2 to 5 at Re 100,000 is 0.54 to 0.59 against the measured 0.55 to 0.70.
- **Minimum drag** differs: the model's is laminar friction, 0.0066 to 0.0108 (the same Blasius values Ananda et al. quote), against their measured 0.01 to 0.02. Their plates are 4.3 % thick with elliptical edges, so they carry pressure drag a sheet of paper does not; paper is 0.1 mm thick, but its folded nose is not, so the model's drag is probably low by an unknown amount.

## Exact theory

- Elliptic wing, aspect ratio 8: lift slope 4.84 per radian against Prandtl's lifting line 5.03. Lifting-line theory is known to be high at this aspect ratio, so this is the expected direction.
- Slender delta, aspect ratio 0.25: 0.377 against Jones's `πA/2` = 0.393, approaching it as the wing gets more slender.
- Delta wing, aspect ratio 0.5: vortex-lift constant `Kv` = 3.03, against Polhamus's slender-wing limit π.
- Circular disc face-on: added mass 2.679 ρa³ against the exact 8/3.

## Things found along the way

- The model finds the classic dart's **Dutch roll unstable**: sideslip barely turns its nose back into the wind, and the wobble doubles in about 0.85 s. Winglets 10 mm high make it stable (it then halves in 0.3 s), but on the default throw they cost distance (9.1 m becomes 6.6 m). This matches the common advice to add winglets to a plane that wobbles; it has not been checked against a measurement.
- A plain dart with no up-elevator only balances at zero lift and dives. Real darts usually fly because the back edges curl up; the model needs about 5° to 10° of elevator.
- The simple arrow's balance point is behind its neutral point; it needs a paper clip on the nose (2 g by default).

## Not verified

- A real throw of these exact folds, timed and measured.
- A real printer printing the guide at 100 %, and a plane folded from it.
- The app on a real phone, Safari or Firefox. It was tested in Chromium (desktop and phone-sized screens).
