# Reference cases

A reference case says: for these data, this outside tool gave these numbers, and Tally must come this close. One JSON file
per statistic, in `cases/<id>.json`, where `<id>` is the statistic's id in `tally/docs/STATS-LIST.md`. The same layout
serves the per-test reports (`tally/docs/test-reports/`), a patch that adds or corrects a statistic, and a user's own
comparison. `case-format.mjs` checks a file: `check(file)` returns a list of problems, empty when the file is sound.

```json
{
  "format": "tally-reference-cases/1",
  "statistic": { "id": "1.9", "name": "Brown-Forsythe; Bartlett, Levene, Bonett" },
  "cases": [
    {
      "id": "B1.levene.1",
      "method": "Levene about the mean",
      "data": { "groups": [[4.1, 5.2], [7.2, 9.9]] },
      "reference": { "kind": "R", "tool": "R, car", "version": "4.3.3, car 3.1.2", "call": "car::leveneTest(center = mean)",
                     "storedIn": "engine/results/test/refs-batch1.json", "at": "/cases/0" },
      "expected": [ { "name": "F", "value": 6.788963214483718, "tolerance": { "rel": 1e-8, "abs": 1e-12 } } ],
      "test": { "file": "engine/results/test/spread.test.mjs", "line": 18 },
      "obtain": { "by": "test-run" }
    }
  ]
}
```

| part | meaning |
|---|---|
| `statistic.id`, `statistic.name` | as in STATS-LIST.md |
| `method` | which calculation the case checks |
| `data` | the input, or `{ "storedIn": path, "at": pointer }` when it is long and already stored |
| `reference.kind` | `R`, `SciPy`, `Python`, `NIST`, `published`, `other software`, or `independent code`: code written for the check in another language, a second implementation and not a library's own routine |
| `reference.tool`, `version`, `call` | the tool, its version and the exact call; `not recorded` where the source does not say |
| `expected[].value` | the outside tool's number |
| `expected[].tolerance` | allowed difference = `abs` + `rel` x the size of the expected value; with `relFloor` the size counts as at least that much (a test written `rel * Math.max(1, |expected|)` has `relFloor` 1). The report tool judges every value again by this rule and calls it a pass only when the difference is inside. `asTested` is a tolerance whose rule the tool could not read from the test, and `statedIn` names the place where the test sets it: such a value is shown as not judged, never as a pass |
| `test.file`, `test.line` | the test that holds the check |
| `obtain.by` | `test-run`: the number Tally gives is read while that test runs. `engine-call`: the report tool calls `fn` of `module` with `args` (after `load()` when `"load": true`) and reads each expected name at the place `read` gives, such as `"F": "test.value"` |

Paths are relative to `tally/`. Only modules under `engine/` may be named in `engine-call`. A reference is always the
output of a tool that is not Tally; a number worked out by Tally's own code or by hand in the test is not a reference case.
Numbers from code written for the check in another language are kept, as kind `independent code`, and are reported
apart: a statistic checked only that way is not counted as passed against a library or tool.

The files in `cases/` are written by `tools/make-test-reports.mjs` from the engine tests and their stored R and SciPy
answers. Which stored case belongs to which statistic is decided by the case's own id or fn only; the hand rules are in
`tools/test-reports/selectors.json`. A case written by hand goes in `cases-by-hand/<id>.json` and is kept as it is; it stands beside the cases read from
the proof tests (both are shown and counted on the page; a row with several parts is judged part by part from both; refs-now, 28 Nov 2026).

## Hand-written cases (`cases-by-hand/`)
Each file holds answers an outside tool gave when asked fresh (R 4.3.3 packages, SciPy, pingouin, or a cited published value), with
`obtain.by = engine-call`: the report tool and `test/cases-by-hand.test.mjs` call Tally's engine with the stored data and compare each
number at the case's own tolerance. The scripts that made the answers are in `cases-by-hand/make/` (`python3 engine/reference/cases-by-hand/make/<script>.py`
in `tally/`, with R and the named packages installed; run for numbers only, nothing ships, no package source was read). Where a tool is
itself approximate (a quasi-Monte Carlo integral, a tabulated constant, an optimiser that stops early) the case says so and widens its tolerance.
`call.mjs` gives a plain name to engine functions that are built by a factory (`createX({ la, dist })`), so a case can name them; it only wires.

Inputs the engine must refuse go in `cases-by-hand/refusals/<id>.json` (format `tally-reference-refusals/1`): each entry gives the data, the engine call
(`engine.module`, `load`, `fn`, `args`) and what the outside tool did (`source.says`, with tool, version and script). No number is compared:
`test/cases-by-hand.test.mjs` passes an entry when the call returns `ok: false` (or `computable: false`), or throws a message matching the entry's `engine.throws` (a regular expression; any other throw fails). The report tool does not read them.
