# Third-party notices

Foldwing's own code is MIT-licensed (see [LICENSE](LICENSE)).

## Shipped code

- **three.js** 0.187.0, used for the 3-D view. MIT licence, Copyright © 2010-2026 three.js authors. The full licence is in `node_modules/three/LICENSE` after `npm install`.

## Published data and methods

The validation numbers in `src/validation/checks.ts` and the calibration constants in `src/aero/model.ts` come from:

- K. Ng, R. Kng, Y. Pey & J. Schlüter, _On the Aerodynamics of Paper Airplanes_, AIAA paper 2009-3958 (27th AIAA Applied Aerodynamics Conference, 2009): the A4 dart's geometry, mass, flight tests and water-tunnel stall angle.
- H. Li, T. Goodwill, Z. J. Wang & L. Ristroph, _Centre of mass location, flight modes, stability and dynamic modelling of gliders_, J. Fluid Mech. 937, A6 (2022): paper plate gliders, and the forward shift of the post-stall centre of pressure.
- G. K. Ananda, P. P. Sukumar & M. S. Selig, _Measured aerodynamic characteristics of wings at low Reynolds numbers_, Aerospace Science and Technology 42, 392–406 (2015): flat-plate stall, maximum lift, minimum drag and aerodynamic centre; and their quotation of A. Pelletier & T. J. Mueller, _Low Reynolds number aerodynamics of low-aspect-ratio, thin/flat/cambered-plate wings_, J. Aircraft 37 (2000), for span efficiency.
- W. H. Wentz & D. L. Kohlman, _Wind tunnel investigations of vortex breakdown on slender sharp-edged wings_, University of Kansas, FRL 68-013 (1968): vortex breakdown on an 80° delta; no vortices on a 45° delta.
- E. C. Polhamus, _A concept of the vortex lift of sharp-edge delta wings based on a leading-edge-suction analogy_, NASA TN D-3767 (1966); J. E. Lamar, _Extension of leading-edge-suction analogy to wings with separated flow around the side edges at subsonic speeds_, NASA TR R-428 (1974).
- S. F. Hoerner, _Fluid-Dynamic Drag_ (1965) and _Fluid-Dynamic Lift_ (1985): normal force of flat plates at 90°.
- J. Katz & A. Plotkin, _Low-Speed Aerodynamics_, 2nd ed., Cambridge University Press (2001): the vortex-ring lattice.
- H. Lamb, _Hydrodynamics_, 6th ed. (1932): added mass of a disc.
- R. T. Jones, NACA Report 835 (1946): slender-wing lift.
- H. Blasius (1908): laminar flat-plate friction.
- The EISPACK routines `balanc`, `elmhes` and `hqr` (B. T. Smith et al., 1976) as the pattern for the eigenvalue solver, written from scratch.
- Fold sequences: the classic dart (traditional); the Nakamura lock as described at foldnfly.com (design 29, "Lock Bottom"); the simple arrow (traditional). The diagram conventions follow A. Yoshizawa, S. Randlett and R. Harbin.

No text, figures or code from these sources are included; only the numbers cited.

## Development tools

Vite, TypeScript, Vitest, Playwright, ESLint, typescript-eslint, Prettier, vite-node and their dependencies build and test the project and are not shipped; their licences are in their packages under `node_modules`.
