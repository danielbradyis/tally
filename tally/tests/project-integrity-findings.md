# Project integrity audit: findings (16 Dec 2026)

Suite: `tests/project-integrity-adversarial.test.mjs` (49 passing, 2 marked `todo` for the findings below).
Run from `tally/`: `node build.mjs && node --test tests/project-integrity-adversarial.test.mjs`

## Fixed in this job

**B1. Opening another project within 0.4 s of an edit lost the edit and overwrote the first project's sheet with the second's** (`source/web/shell.js`, `tableChanged`).
The delayed save read `A.table()` when it fired, by which time that was the next project's table, and wrote it into the project that had been edited.
Reproduce (before the fix): open project A, paste a value, call `TallyShell.openProject(B, 'data')` in the same tick, wait 1 s: A's stored sheet equals B's.
Fix: `settle()` writes a waiting save to its own project before another project, Home or Learn opens; the timer does nothing if its project is no longer open.
Guarded by three tests named `1 page: an edit, then ... inside the 0.4 s save wait`.

## Open: outside the files this job may edit

**F1 (FIXED on main). The blank datasheet CSV neutralises spreadsheet formulas** (`source/web/plan-seal.js` line 735, `blankDatasheetCsv`).
Cells starting with `=`, `+`, `-` (non-number), `@`, tab or carriage return are now guarded via `TallyData.safeCell` (with an inline fallback when `TallyData` is not loaded). Test `7 blank sheet: a formula typed as a measure name is not run by a spreadsheet` is now active and passing.

**F2 (FIXED on main). Two tabs changing the same project now notify both tabs visibly** (`source/web/project.js`, `sync` and `save`).
On a concurrent conflict for the same project, the saving tab warns visibly via `TallyApp.say(..., 'error')`, and the displaced tab warns visibly via `TallyApp.say(..., 'error')` when its `storage` listener replaces the version it had saved or opened. Test `6 tabs: the tab whose edit is replaced ... is told` is now active.

**F3. Five existing page tests fail on the base commit `8f026ce8e`, before any change of this job.**
`plan-allocation-blocks-page` (l1i), `plan-allocation-fixes-page` (allocation storage and safety; L1e screens), `plan-allocation-page` (allocation on the Plan), `plan-allocation-reach` (more units than the saved layout can ever hold).
Four time out waiting for `#rail .nv:has-text("Plan")`; the fifth reads empty text where it expects "240". Checked by building the base `shell.js` and running them: same five failures.

## Observations, no change needed

- The `.tally` file written by the desktop holds the name, experiments and runs only (`project_save`); sheets, plans, exclusions and results live in the stored project JSON. The save, close, reopen, re-run round trip is therefore tested on the stored JSON (page and store) and the file path is tested for runs and for hostile answers from the desktop.
- A hostile `__proto__` or `constructor` key in stored text stays plain data; no record takes it as a prototype and `Object.prototype` is untouched.
- `openFile` refuses every hostile answer tried with fixed words and adds nothing to the open projects; `saveFile` returns the desktop's raw text in `message` for a refusal, but the screen shows fixed words only.
- Renaming a measure column keeps the result (its words follow the sheet, `names.js`); any change to a value, exclusion, role, row or group assignment clears it at once.
