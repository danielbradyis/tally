# Data audit: stored test inputs and reference fixtures (19 November 2026)

Scope: `tally/engine/` (not `multivariate/`, not the survival frailty kidney checks, already replaced), `tally/tests/`, `tally/docs/research/2026-11-16 R reference values/`. Rule: `docs/reference/licences.md` (data may be the code licences plus CC0, US federal works, OGL v3, ODC-By; never share-alike, non-commercial, unlicensed or NIST Standard Reference Data). No code changed.

Method: grep of every `.R`, `.py`, `.mjs`, `.json`, `.tsv`, `.csv` for `data(`, `pkg::name`, `read.csv`/`fromJSON`/`json.load`, URLs and download calls; grep for the dataset names in the brief and common R, Python and textbook names; a value-signature scan (opening values of about 45 well-known datasets, among them iris, mtcars, ToothGrowth, sleep, Puromycin, BOD, kidney, aml, lung, veteran, sleepstudy, ryegrass, Pontius, Misra1d); every generator's data header and every `data`/`source` field. Almost all inputs are seeded simulations or invented values; the exceptions follow.

## Inputs taken from outside sources

| # | Dataset | Where (file:line) | Source | Stated licence | Verdict | Use |
|---|---|---|---|---|---|---|
| 1 | `aml` (23 patients, Miller 1981) | before 95bad15d and 249bec70: `engine/survival/test/rcheck.test.mjs:29` (values); `engine/survival/test/rcheck.R:20` (R `aml`, outputs in `rcheck.json`); read from `docs/research/2026-11-followup/reference-values.json:3064-3490` by `engine/survival/test/survival.test.mjs:16,45,84,104,267`, `engine/survival/test/interval.test.mjs:14`, `engine/results/test/survival.test.mjs:12,24-36` | R survival package | none for the data; package LGPL (>= 2); the JSON says only "public example" | not allowed (unlicensed; same ground as kidney, `engine/survival/NOTES.md:40`) | replaced 2026-11-19 by seeded synthetic sets (survival 95bad15d, results 249bec70) |
| 2 | Bland and Altman (1986) peak flow, 17 pairs | `engine/results/test/assoc.test.mjs:66-67` | Lancet i:307-310 (cited at `assoc.test.mjs:3-4`) | none (journal copyright) | not allowed (unlicensed) | replaced 2026-11-19 by synthetic readings (249bec70) |
| 3 | Dissolution profiles R 83 85 90 / T 78 83 87 and the 10-point pair | `engine/qc/test/published.test.mjs:18,23` | Schmidt, bebac.at Athens 2019 slides (`engine/qc/REFERENCES.md:8-9`) | none stated | unclear (no licence; flag) | replaced 2026-11-19 by seeded synthetic profiles (0836b690) |
| 4 | USP FAQ content uniformity example (mean 105.9, SD 5.0, 10 units) | `engine/qc/test/published.test.mjs:38-40` | usp.org FAQ (`engine/qc/REFERENCES.md:10`) | none stated | unclear (two summary numbers only; flag) | stored (summary, units are built from it) |
| 5 | Mendel's dihybrid counts 315, 108, 101, 32 | `engine/results/test/basic.test.mjs:2,88-95` | Mendel 1866 | public domain by age, not on the list | unclear (public domain by age is "pending licence decision", `docs/research/2026-11-followup/datasets-checked.md:7`) | replaced 2026-11-19 by a seeded draw (249bec70) |
| 6 | `bcos` (Finkelstein and Wolfe 1985) | `docs/research/2026-11-16 R reference values/interval_r.R:47,55,80`; four derived statistics in `refs-interval.json:10` | R interval package | GPL package data (`interval_r.R:55`) | not allowed as data | loaded by the reference script only; raw data not stored; no test reads the `bcos` block |
| 7 | Puromycin, BOD, ryegrass, budworm designs | `docs/research/2026-11-16 R reference values/make_rules2.py:101-106,108-110,134`; `make_rules.py:191-192`; used by `engine/nls/test/nls.test.mjs:64-65`, `bound.test.mjs:4`, `engine/glm/test/make-dose-refs.R:2` | R datasets, drc, Collett | n/a: only the dose or time grid is copied, every response is simulated (seeds 20261118-20261127) | allowed | stored (simulated) |
| 8 | Drosophila trial runs (fly climbing, sleep, infection) | `docs/design/chat-trials/2026-11-17 Drosophila trial runs/*.csv`, read by `engine/results/test/models.test.mjs:9,120`, survival tests, `refs-rules.json` `G3.fit4pl.fly.1` | Oscail, seeded simulation (`drosophila_trials.py`, seed 20261117) | project MIT | allowed | stored |
| 9 | NIST StRD Misra1d | `engine/nls/NOTES.md:39`; `docs/research/2026-11-16 R reference values/make_nls.py:210`, `refs-nls.json:1581` | NIST SRD 140 | copyrighted SRD | not allowed | named only (not built) |

Counts (rows 1-9): allowed 2 (rows 7, 8), not allowed 4 (rows 1, 2, 6, 9; stored: 1, 2), unclear 3 (rows 3, 4, 5).

## Reference values only (published numbers used as expected outputs)

- NIST/SEMATECH e-Handbook 7.2.6.3, Howe k2 = 2.217 (inputs N 43, p 0.90, 0.99 only): `engine/qc/test/published.test.mjs:11-14`. US federal work, not SRD: allowed.
- USP-NF <905> Table 2 constants and case formulas (k 2.4 and 2.0, L1, L2): `engine/qc/test/published.test.mjs:31,43`; licence not stated, formulas only.
- Wan et al. 2014 Table 1 d2 constants (n 2, 5, 10, 27, 50): `engine/planning/test/planning.test.mjs:2,105-106`; open-access paper (BMC, CC BY): allowed with credit.
- Printed summaries next to rows 2 and 5: Bland-Altman mean 2.1 and SD 38.8 (`assoc.test.mjs:4,72`); Mendel chi-square 0.47 (`basic.test.mjs:95`).
- frailtyEM's published kidney output, citation only, no test: `engine/survival/NOTES.md:41`.
- Formula citations with invented inputs (Cochrane Handbook 6.5.2.2, Wan 2014, Luo 2018, Whitehead 2016, NIST e-Handbook 7.3.1): `tests/refs-earlier.json` (`source` fields, e.g. lines 392-448).

## Outside the audited folders but read by audited tests

`docs/research/2026-11-followup/reference-values.json` also stored real data in further cases; see "Research folders" below (five raw inputs removed 2026-11-19; the aml inputs removed too (3f1cd838), its cases now reference values only).

## Network

No test or generator fetches anything at run time: no `data(` downloads, no URLs in generators, no `download.file`, `urllib` or `requests`. The only `fetch` calls go to a local server on 127.0.0.1 (`tests/drive.mjs:20`, `engine/results/test/browser-run.mjs:55,89`; `engine/distributions/test/measure.mjs:46` serves its test page on 127.0.0.1).

## Folders needing replacement data

1. Done (95bad15d): `tally/engine/survival/test/` (aml: `rcheck.test.mjs`, `rcheck.R`, `rcheck.json`, `survival.test.mjs`, `interval.test.mjs`).
2. Done (249bec70): `tally/engine/results/test/` (aml in `survival.test.mjs`; Bland-Altman in `assoc.test.mjs`; Mendel in `basic.test.mjs` if public domain by age is refused).
3. `tally/engine/qc/test/` (`published.test.mjs`: slide profiles done (0836b690); still USP FAQ example, unless their licences are cleared).
4. Outside scope: `tally/docs/research/2026-11-followup/reference-values.json` (aml cases and the cases listed above): done, raw inputs removed, reference values only (644d030c, 3f1cd838).

## Research folders (19 November 2026)

Scope: every data file under `tally/docs/research/` except `2026-11-16 R reference values/` (above); there is no root `docs/research/` (the brief's path for `reference-values.json` is `tally/docs/research/2026-11-followup/`). Same rule and method as above; `reference-values.json` read case by case (83 cases: 63 invented, 1 invented with ties, 1 seeded simulation, 8 worked checks from the plan, and the 10 below).

| # | Dataset | Where (file:line) | Source | Stated licence | Verdict | Action |
|---|---|---|---|---|---|---|
| R1 | Hollander and Wolfe lung function, 3 groups (14 values) | `reference-values.json:946` `G1.kruskalDunn.1`; inline in `make_refs.py:249` | Hollander and Wolfe 1973, p. 116 (R `?kruskal.test` example) | none (book) | not allowed (unlicensed) | raw input removed (`args: null`); citation, expect and checks kept as reference values only |
| R2 | Puromycin, treated (12 pairs) | `reference-values.json:2162` `G3.michaelisMenten.1`; `make_refs.py:435-436` | Treloar 1974, R `datasets::Puromycin` | none for the data | not allowed (unlicensed) | removed, as R1 |
| R3 | Misra1d (14 pairs) | `reference-values.json:2286` `G3.misra1d`; `make_refs.py:460-461` | NIST SRD 140 | copyrighted SRD (the old `data` field wrongly said public domain; corrected) | not allowed | removed, as R1 (expect holds the NIST certified values) |
| R4 | Pontius (40 pairs) | `reference-values.json:6706` `G12.pontius`; read by `make_refs.py:918` from `nist_dl/`, which is not in the repository | NIST SRD 140 | copyrighted SRD (same correction) | not allowed | removed, as R3 |
| R5 | Krippendorff 2011, 4 coders x 12 units | `reference-values.json:6053` `G10.krippendorff.2011`; `make_refs.py:821` | Krippendorff 2011, "Computing Krippendorff's alpha-reliability" | none (paper) | not allowed (unlicensed) | removed, as R1 (published alphas 0.743, 0.849, 0.797 kept in `data`) |
| R6 | `aml`, 23 patients | `reference-values.json:2968,3002,3025,3067` (after 3f1cd838) (`G6.*.aml`); `make_refs.py:553-555` | Miller 1981, R survival | none for the data | not allowed (row 1 above) | **removed** (3f1cd838): reference values only; no test reads the inputs (survival 95bad15d, results 249bec70) |
| R7 | JAHANMI2, lab 1 batch 1 (30 values) | `reference-values.json:6887` `G12.weibull.jahanmi2`; read by `make_refs.py:956` from `nist_dl/` (not in the repository) | NIST/SEMATECH e-Handbook (Jahanmir, NIST Ceramics Division), not SRD | US federal work | allowed (US federal works, `licences.md`); credit needed in `THIRD_PARTY_LICENSES.md` if it ships | kept |
| R8 | OpenAlex works counts by ERC descriptor | `2026-11-field-statistics-data/*.tsv` | OpenAlex (counts), ERC panel descriptors (text) | OpenAlex CC0; ERC text not stated in the files | counts allowed; descriptor text unclear (not checked here; research use only, not shipped) | kept |
| R9 | `G4.*` worked checks, `G10.keyness.1` | `reference-values.json` (`data`: plan sections 3.5, 4.1) | plan worked examples (a few summary numbers each) | project | allowed | kept |

Counts: allowed 2 (R7, R9) plus R8 counts; not allowed 6 (R1-R6), removed 6 (R1-R5; R6 in 3f1cd838); unclear 1 (R8 descriptor text).

Grep check (ids, `reference-values.json` readers, `2026-11-followup`): no test, tool or generator reads R1-R5. The 12 engine tests that load the file look cases up by id (`G1.kruskalDunn.2`, `G1.dunnett.1`, `G9.orderedLogit.1`, `G6.*.aml` (before 95bad15d and 249bec70) and others), never R1-R5; they and `emmi/stats/test/agreement.test.js` pass (156 tests) after the change. `make_refs_2.py:46` reads only invented cases; `make_nls.py:209` names Misra1d without data; `pipeline/tally-v1/spec-track/pipeline.yaml` names ids only.

Still holding not-allowed raw data (outside this change's files, listed for follow-up); all three since done:
1. Done (3f1cd838: inputs not held, records copied from `reference-values.json`): `tally/docs/research/2026-11-followup/make_refs.py` (generator): inline R1, R2, R3, R5, R6 at the lines above; a rerun would write them back into `reference-values.json`. It needs R and its venv, so it was not edited or rerun here.
2. Done (78662dd0: seeded synthetic set): Krippendorff 2011 data (R5) are stored separately in `tally/emmi/stats/test/agreement.test.js:13` and `tally/emmi/stats/check/make-krippendorff-ci.js:8` (CI reference `emmi/stats/test/G10.krippendorff.ci.json`); they do not read `reference-values.json`.
3. `aml` (R6), as row 1: done (95bad15d, 249bec70, 3f1cd838).

Not data sets (no audit needed under this rule): `2026-11-12 figures/colour/palettes.json` (colour sets, licence per set in the file), `2026-11-12 figures/journal-figure-rules.json` and `publishers/*.json` (journal rules and OpenAlex metadata), `graph-choice/sim/*.csv` (seeded simulation), the word-frequency scripts (decision-walk scenarios, no data).
