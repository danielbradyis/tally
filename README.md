# Tally

> **Tally is in Public Beta (`v1.0.0-beta.4`).** Please confirm critical publication results independently and tell us what you find: [tally@oscail.app](mailto:tally@oscail.app). Your feedback shapes the next version.

**Statistics with confidence.** Free, open source software to plan, analyse and report experiments. You do not have to pick the statistical test: describe your experiment and your data, and Tally rules out what does not fit.

**Public Beta (`v1.0.0-beta.4`)** from [Oscail Institute](https://oscail.app), a vibe coding institute opening barriers so everyone can access the software they need, and a "no clones" zone built from the ground up around real user needs.

Every calculation is verified against R, SciPy, statsmodels and mpmath with automated tests (more than 20,000 automated test cases across 1,700+ test files and 100,000+ reference values checked). See [How Tally is verified](https://oscail.app/verified) and the [full catalogue of 572 statistical tests](https://oscail.app/tally-tests).

## What it does
- **Plan before you collect.** Describe the experiment, work out the sample size, make randomisation and blinding lists, print blank datasheets (including technical replicate readings), and seal the plan with an optional trusted timestamp (only a fingerprint leaves your computer).
- **Safe data handling.** Paste from Excel or open CSV and XLSX files without silent date or gene-name changes (`SEPT9` and `00123` stay as written; blank cells never become zero).
- **572 statistical tests, models and checks.** Two-group, multi-group (including adaptive Welch's ANOVA and multi-group ANCOVA), paired, repeated-measures, factorial, blocked, correlation, regression, categorical, survival and specialist methods, verified against R and SciPy with automated tests.
- **Structure and replicate checks.** Pairing, shared cages or containers, technical replicate averaging within each independent unit, and clear identification of the true experimental unit.
- **Publication figures and multi-panel layouts.** Editable SVG, PNG and PDF figures with colour-blind safe defaults, multi-panel figure composition, and poster layouts.
- **Write and Supporting Information.** Draft your paper beside live-linked results, with automatic 64-character SHA-256 dataset fingerprints, Supporting Information PDFs, Word (`.docx`) reports, and ARRIVE 2.0 checklists where applicable.
- **Private and offline.** Runs locally on your own computer. No account, no subscription, no telemetry. On Windows, check for new releases anytime from **Tally Updates** (off by default until you click).

## Get started
Download the Windows installer (`Tally_1.0.0-beta.4_x64-setup.exe`) or the offline single-file Mac/Linux/browser version (`Tally-1.0.0-beta.4-Mac-and-Web.html`) from the [latest release](https://github.com/danielbradyis/tally/releases/latest) or [oscail.app/download](https://oscail.app/download), then read the [How to use Tally](docs/HOW-TO-USE-TALLY.md) guide.

## Help shape Tally
1. **Support the work:** [ko-fi.com/oscailoffice](https://ko-fi.com/oscailoffice)
2. **Test it:** run a real workflow with **Trial notes** on and send the exported `.txt` notes. Optionally think aloud, transcribe the recording in full with Gemini, and send the text. **Please do not send audio or video files.** [Public Beta Hub](https://drive.google.com/drive/folders/1najJSbfggNG818cOqpl8VgxUxNhZNY6T).
3. **Co-develop a specialist Tally Patch:** explore the 116 research fields on [oscail.app/tally-patches](https://oscail.app/tally-patches) and the read-only [Master Patch Registry](https://docs.google.com/spreadsheets/d/1foTpZeksnEtLp2O_ZFp81o46U-f9VnkuuDLwBp6YJ7Y). Experts email [tally@oscail.app](mailto:tally@oscail.app) with name, ORCID and field.

   **Note: Because `@oscail.app` uses a `.app` domain, our replies sometimes land in spam folders. Please check your spam folder for emails from `oscail.app`.**

4. **Share it, translate it, improve the code.** You do not need to code; vibe-code with your own AI account (we cannot supply AI tokens or API credits).

## Licence
MIT, Copyright (c) 2026-2027 Daniel Brady. See `LICENSE` and `THIRD_PARTY_LICENSES.md`.
