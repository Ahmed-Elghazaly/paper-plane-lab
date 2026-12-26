# The fold guide

The printed guide is drawn from the same fold sequence that the flight model uses, so the crease pattern and the plane that flies cannot disagree.

## The sheet at actual size

`sheetSvg` in `src/guide/diagram.ts` writes an SVG whose `width` and `height` are the paper's size in millimetres (`210mm × 297mm` for A4) with a millimetre viewBox. Printed at 100 % it is exactly the sheet; a 50 mm bar along the left edge lets you check. In the app, **Print the fold guide** prints with `@page { margin: 0 }`, so the drawing starts at the paper's corner. Most printers cannot print the outer 3–5 mm, which costs a little of a few lines but moves none.

Every crease is recorded where it was made, on every layer it passes through, and mapped back to the unfolded sheet. Each step that folds through several layers therefore draws several lines, and on layers that had already been turned over a valley fold becomes a mountain on the printed side. Elevator slits are drawn as solid red cuts. Numbers in circles are the step that makes each crease.

Line styles follow the usual origami diagram conventions (Yoshizawa–Randlett): valley folds (towards you) are dashes, mountain folds (away from you) dash-dot-dot.

## Step diagrams

Flat steps show the paper before the fold, both halves, with the fold line and an arrow from the paper that moves to where it lands; turned-over layers are shaded. The 3-D steps show the folded half from the side with the fold line, and a view of the finished plane from the front (wings) or from above (elevators, highlighted).

## Checks

- Area is conserved by every fold, and the mass of the folded plane equals the sheet's (tested for all three designs on A4, Letter and A5).
- The A4 dart's span is 160.0 mm with a 25 mm fuselage; its second fold meets the edge 43.5 mm above the bottom (`297 − 105 / tan 22.5°`).
- The Nakamura lock's first horizontal crease is half way between the top and 25.4 mm, and the plane's nose is that folded edge.
- A browser test prints the page and measures the sheet at 793.7 × 1122.5 CSS pixels, which is 210 × 297 mm at 96 px per inch.

Not checked: printing on a real printer, and folding a real plane from the printout.
