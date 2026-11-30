# Stitchform upgrade handoff

The published Stitchform app now supports flat crochet and knitting from a photo, with 4–300-stitch charts, up to 50 yarn colors, crop/brightness/contrast tuning, craft-specific gauge, mirror/rotate, stitch editing, undo/redo, printed-pattern scanning, offline OCR, and export packages. The public app is at https://stitch-from-photo-unwelltrip.zocomputer.io; the printed-pattern scanner is at `/scan`.

The photo workflow stays on-device and exports a chart PNG, tiled chart PDF, row instructions in Markdown/PDF, a stitch-diagram PDF, and a README. The printed-pattern scanner runs English OCR locally on up to 8 page images, lets users edit and reorder the results, then exports an editable transcript, print-ready transcript PDF, source-page PDF, original images, and a README. OCR confidence is advisory; it does not decode chart-grid symbols into stitches, so users must proofread counts and abbreviations.

Verification: 27 unit tests passed across 5 files; TypeScript check and production build passed. The public scanner was exercised end-to-end: local OCR recognized the sample, a repeat scan succeeded offline, both scan-package PDFs were generated, and the phone viewport had no horizontal overflow. The photo-pattern ZIP was also generated and verified in-browser.

The project archive includes source and `dist/`, excludes `node_modules/` and `.git/`, and contains local OCR cores, English data, license notices, and the sample scan. Use `bun run test`, `bun run typecheck`, and `bun run build` for checks. Zo manages the hosted process.
