# Changelog

Все значимые изменения проекта фиксируются в этом файле.

## [Unreleased]

### Added

- CP-01 strip-cutting core with strict TypeScript and deterministic calculations.
- Reference plans and tests for one-cabinet and two-cabinet orders.
- CP-01 verification report: 11/11 tests pass.
- CP-00 repository and documentation baseline.
- MPE decision `EXPERIMENT`.
- Prototype validation plan with checkpoints CP-00–CP-05.

### Fixed

- Exact-fit parts and strips no longer require a fictitious kerf after the sheet edge.
- Saw-pass count excludes cuts where a part or strip ends exactly at the sheet edge.
- Undo follows global placement order, including placements added to an earlier strip.
- Overflow regression now uses two 1024 mm strips; two 1023 mm strips correctly fit.

### Not started

- Prototype implementation.
- GitHub Pages deployment.
- Five-person validation.
