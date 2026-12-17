# Tally tests

From `tally/`:

    npm test               the engine (source/web/stats.js) against refs.json and hostile datasets
    node --test tests/random.test.mjs
                           5,818 seeded random cases against SciPy and statsmodels (refs-random.json, made by
                           tests/random/make_refs_random.py; method and tolerances in docs/statistics-verification.md)
    npm run test:page      build Tally.html, then the same checks on the engine inside it
    node tests/drive.mjs Tally.html 1440 900 tests/shots/p tests/page.mjs
                           the page in headless Microsoft Edge: start screen, grid (paste keeps SEPT9,
                           00123 and 1,5 as typed; undo), CSV safety, every wizard route (Welch, Welch on
                           logs, Mann-Whitney, scores, Welch's ANOVA with Holm and the shared-ID question,
                           paired t on logs, Pearson, unsupported outcomes), all ten lessons, dragging a
                           dot, two simulations, Night. Ends "PASSED n / n"; screenshots in tests/shots/.
    cd src-tauri && cargo test --lib
                           the desktop host: file types, path decoding, atomic saves

`refs.json` is made by `val/make_refs.py` (see `val/README.md`). Each case names an engine function, its
arguments and the expected values with their source (SciPy, R or an independent Python enumeration).
`drive.mjs` is a copy of Gloss's Edge driver that waits for Tally and counts PASS and FAIL results.
