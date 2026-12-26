# The physics

Foldwing goes from fold lines to a flight path in five steps. Everything below is in SI units (metres, kilograms, seconds); angles are radians in the code.

## 1. Folding the paper

The sheet is mirror-symmetric, so only the left half is folded (`src/fold/flatFold.ts`). The paper is a list of **facets**: each is one layer, stored as a polygon in unfolded sheet coordinates plus the affine map that puts it where it now lies, whether it is face-up or face-down, and its place in the stack.

A fold is a line, a side and a direction. Every selected facet that crosses the line is cut in two (Sutherland–Hodgman clipping); the part on the moving side is reflected across the line (a 2-D reflection composed with the facet's map), turned over, and stacked on top (valley fold) or underneath (mountain fold) in reversed order. The crease is the line's chord through the facet, mapped back to the sheet. Because the moving layer is face-down for every later fold, a valley fold seen by the folder is recorded as a mountain on the printed side of that layer. Area is conserved to round-off, and the tests check it.

The three designs (`src/fold/designs.ts`) are built from geometric constructions, not from stored drawings:

| Step                  | Dart                                                                                                         | Nakamura lock                                                        | Arrow |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ----- |
| Corners to the centre | 45° folds from the top centre                                                                                | same                                                                 | same  |
| Second fold           | slanted edges to the centre (22.5° from the centre line)                                                     | point down to 25.4 mm (1 in) above the bottom edge                   | –     |
|                       |                                                                                                              | new corners to the centre; they meet `W/2` below the first crease    |       |
|                       |                                                                                                              | the small triangle folded up over them (only the "nose" layers move) |       |
| Fold in half          | mountain on the printed side                                                                                 | same                                                                 | same  |
| Wings                 | down along a line `h` above the bottom crease (25 mm by default, slanted if the nose and tail depths differ) | same                                                                 | same  |

The Nakamura dimensions follow the "lock bottom" instructions at foldnfly.com (point folded down to about 1 inch from the bottom edge, fuselage about 1 inch).

## 2. The plane in 3-D

`src/fold/assemble.ts` stands the folded half up as the right side of the fuselage: a point `(x, y)` of the folded half goes to `(y, 0, W/2 - x)` in a frame with x forward, y to the left and z up, which makes the printed side face outward. The wing region (beyond the wing fold) is turned about the fold line by 90° minus the dihedral (Rodrigues rotation). Winglets turn about the tip line and elevators about their hinge, before the wing's rotation. A slanted wing fold therefore gives the wing a real incidence relative to the bottom crease, as it does in paper.

**Mass properties** are exact for thin polygons: each layer is fanned into triangles, and the second moment of a triangle with vertices a, b, c is `m/12 · (aaᵀ + bbᵀ + ccᵀ + ssᵀ)` with `s = a + b + c`. The inertia tensor about the centre of mass follows with the parallel-axis theorem. Paper is `grammage × area`, so an A4 sheet at 80 g/m² is 4.990 g; a paper clip is a point mass on the keel.

## 3. Aerodynamics

### The vortex lattice

The wing (with its winglets) is one grid from tip to tip, and the keel is a second, vertical grid whose top row is the wing root (`src/aero/fromDesign.ts`). Chordwise stations follow the wing fold, so the planform is the true outline of the folded layers. Each panel carries a vortex ring with its front edge at the panel's quarter chord; the boundary condition (no flow through the panel) is applied at the three-quarter-chord point, and the last row sheds straight trailing vortices downstream (Katz & Plotkin, _Low-Speed Aerodynamics_, ch. 12). Deflected elevators keep their panels in the wing plane and take the deflected normal.

The Biot–Savart kernels use a smooth (Scully-type) core of 0.2 mm, `h / (h² + r_c²)` in place of `1/h`. It changes nothing a centimetre away, but where the keel's top edge lies on the wing root it keeps two coincident vortex lines from inducing unbounded velocities. (Before this fix, a tiny sideslip produced a side force twice the plane's weight; the tests now check that the lateral derivatives are smooth.)

For the six unit motions `(u, v, w, p, q, r)`, one LU factorisation gives the ring circulations, and the force on every surface segment follows from the Kutta–Joukowski law, `F = ρ Γ (V × dl)`, with `V` the full local velocity (motion plus everything the lattice induces). Since both `Γ` and `V` are linear in the motion, each segment's force is a quadratic form in the state; the model stores the 6 × 6 forms, so evaluating it costs a few thousand operations.

Checks: a rectangular wing of aspect ratio 2 on a 50 × 20 grid gives a lift slope between 2.45 and 2.56 per radian (lifting-surface theory gives about 2.47; Helmbold's estimate is 2.60); an elliptic wing of aspect ratio 8 gives 4.84 against Prandtl's lifting-line 5.03 (lifting-surface theory is lower than lifting line, as it should be); a slender delta approaches R. T. Jones's `πA/2`.

### Sharp edges: suction lost, vortex lift gained

A rounded leading edge feels a forward suction force; paper's edge is sharp, so the flow separates there and that suction is lost (this is why a flat plate's drag at small angles is close to `CL tan α`, and why its span efficiency is low). The model splits every segment force into its part normal to the paper, which it keeps, and its in-plane part, which it removes.

The separated flow rolls up into vortices over swept leading edges and over the side edges (wing tips, the keel's bottom edge). Polhamus's **leading-edge suction analogy** (NASA TN D-3767, 1966) says the vortex returns the lost suction as normal force; Lamar (1974) extended it to side edges. The model applies it strip by strip: the in-plane force of each spanwise strip, and of each free-edge segment, comes back as normal force on the side the strip is loaded towards, at the centroid of where the suction was produced. A leading edge needs enough sweep for a stable vortex: the weight ramps smoothly from 0 at 45° (Wentz & Kohlman saw no vortices on a 45° delta) to 1 at 60°. The direction uses the sign of the strip's bound-vortex load, switched smoothly through zero so a winglet whose load changes sign does not flip its vortex abruptly.

For a slender delta this reproduces Polhamus's constant `Kv ≈ π` (3.03 at aspect ratio 0.5). On a rectangular plate it moves the centre of pressure aft as the angle grows, as measured.

### Skin friction

Laminar flat-plate friction (Blasius), `Cf = 1.328 / √Re` with Re on the local chord, acts on both faces of every strip along the in-plane flow. Paper planes fly at Re 30,000–150,000, below transition.

### Stall

Past the stall each panel feels the force of a flat plate in separated flow, `½ ρ CN90 |V| (V·n) A`, with CN90 from Hoerner's tables (1.17 for a square plate, 1.2 up to aspect ratio 5, rising to 1.98 in 2-D). Just past the stall the centre of pressure lies ahead of the area centroid; following Li et al. (2022) it is moved forward by 0.2 chord at the stall, shrinking to zero at 90°.

The two regimes are blended by a smoothstep in the angle of attack (Li et al. use a tanh of the same shape; the smoothstep has compact support, so the linear range is exactly attached). Its centre is:

- for unswept sharp edges, the angle at which the most loaded strip reaches a section lift coefficient of 0.82; that limit is **calibrated** so a rectangular plate of aspect ratio 3 stalls at 10° at Re 60,000 (Ananda et al. 2015);
- for vortex-dominated wings, the angle at which the vortex breaks down over the trailing edge, linear in sweep through two **calibration points**: 30° at 67.5° (the A4 dart's water-tunnel stall, Ng et al. 2009) and 38.25° at 80° (Wentz & Kohlman 1968).

Its half-width is 3° for edge stall and 6° for vortex breakdown, which creeps from the trailing edge to the apex.

### Added mass

The paper has to push air along whenever it accelerates. For a 5 g dart the air moving with it in heave is about 1.6 g, a third of its own mass, so it matters for the short-period and phugoid modes. The added-mass matrix comes from potential flow: a doublet sheet (vortex rings on the panel edges, no wake) with the body's normal velocity imposed at every panel centre for each of the six unit motions, `M_lk = ρ Σ μ_k (U_l · n) A` (Lamb, _Hydrodynamics_, §120). The panel solution converges slowly near the sharp edges, so it is computed on two grids and Richardson-extrapolated; a circular disc then gives 2.679 ρa³ against the exact 8/3.

## 4. Flight

`src/flight/dynamics.ts` integrates the rigid body in six degrees of freedom with a unit quaternion for attitude: earth position, attitude, body velocity and body rates. The mass matrix is the rigid body's mass and inertia plus the 6 × 6 added mass; the right-hand side is the aerodynamic force and moment, gravity, and the rigid-body gyroscopic terms. The aerodynamic forces are quasi-steady (they depend on the present motion); the added mass supplies the acceleration reaction. A fixed fourth-order Runge–Kutta step of 1 ms is used; halving it moves the landing point by under a centimetre (tested).

**Steady glides** (`src/flight/trim.ts`) are the angles where the pitching moment about the centre of mass vanishes; for each, the speed and glide angle follow from balancing the aerodynamic force against the weight (iterated, because friction does not scale exactly with V²). A glide is stable when `dCm/dα < 0`; the static margin is `-dCm/dCL`.

**Flight modes** (`src/flight/modes.ts`) come from the numerical Jacobian of the full nonlinear equations at the glide, with Euler angles in place of the quaternion, split into the longitudinal `(u, w, q, θ)` and lateral `(v, p, r, φ)` sets. Eigenvalues are found by balancing, reduction to Hessenberg form and the shifted QR algorithm (after the EISPACK routines). The modes are named by their shape: two oscillations (short period, phugoid), and laterally a fast roll subsidence, the spiral and the Dutch roll.

## What the model leaves out

- **Flexible paper.** Wings curl and flutter, creases relax, and every real throw is slightly asymmetric.
- **Unsteady aerodynamics** beyond added mass: no wake memory (Wagner/Theodorsen), no rotational lift. Tumbling and fluttering, which need them, are not reproduced.
- **Reynolds-number effects on the stall** and laminar separation bubbles; the friction is laminar flat-plate friction.
- **Turbulence and gusts**; the wind option is a steady, uniform head or tail wind.
- **Thickness**: the layers' thickness (0.1 mm each) is ignored in the geometry.
