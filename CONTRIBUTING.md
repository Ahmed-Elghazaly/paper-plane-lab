# Contributing

1. `npm install`, then `npm run dev` and open the printed localhost address.
2. The folding, aerodynamics and flight code (`src/core`, `src/fold`, `src/aero`, `src/flight`) stays pure (no DOM) and tested in `tests/`. The interface in `src/ui` and `src/render` stays thin.
3. Every physical constant needs a source in a comment and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Explain new physics in [docs/PHYSICS.md](docs/PHYSICS.md).
4. After changing the model, run `npm run validate`. It rewrites [docs/ACCURACY.md](docs/ACCURACY.md) and `src/validation/results.json`; commit both, and explain any check that changes its result.
5. A new design is a fold sequence in `src/fold/designs.ts`. Add tests for its crease positions against a hand calculation, and check its printed guide by folding it.
6. Before pushing, run `npm run check` and `npm run test:e2e`.
7. Write in plain words, in comments and in the interface.
