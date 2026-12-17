# Tally question trial player

**Frozen (19 November 2026).** `questions.json` here is kept as a record only and must not change; the one live
question set is `tools/session-tester/questions.json` (two copies drifted apart, so approved fixes never reached the
trial: fault 62 in `docs/design/prototype-2026-11-18/trial-1-daniel-2026-11-19/faults.md`). `test/frozen.test.mjs`
fails if the file changes.

A trial tool, not the program. One page runs the general questions in `questions.json` with one field's words from
`packs/<field>.json`. Changing a question means editing `questions.json`; a new field means a new pack. The engine
(`engine.js`) never names a field.

- Build: `node tools/trial-player/build.mjs` in `tally/` writes `tools/trial-player/out/trial.html` (not in Git).
- Open: `out/trial.html?pack=mice` (or no `?pack` for the chooser).
- Test: `node tools/trial-player/test/walk.mjs <pack> [walk.json]` clicks through one study, checks every screen for
  unfilled words and script errors, the power numbers against SciPy, and the comment export. A screen the walk does not
  name is answered with its first answer; `__visit` and `__never` list screens that must or must not appear.
  Walks: mice, psychology, cells, silkworms, mice-done (results seen), mice-mixed (three measures, one pooled).
- Comments: a box on every screen; "Your comments" copies or downloads every answer and comment as one text file.
  "Send now" appears only when the page runs as an artifact with the `db` capability: it writes the same answers and
  comments to the `submissions` collection, on a tap only.

Question file (trial 6, 8 November 2026: the order of `ordered-words-v3.md`, wording from the phrasing bank):
`sections` (the four tiles) and `screens`. The data-status question `g_data` comes first; screens ending `_done` are the
past-tense twins for a finished study; `x_` screens explain a version that needs its own place, run or day. An
`option_label` on a measure list may use `{m}`, `{M}` and `{u}` (the measure's unit). Each screen has an `id`, a `section`, a `type` (choice,
multi, text, number, form, names, nod, summary, picture, number_can_do, stamp), `text`, and optionally `options`
(a list, or the name of a pack list), `when` (all must hold: `f` a pack feature, `a` an earlier answer, `c` a fact Tally
works out, `w` a pack word, `p` a pack list), `recommend` (first matching rule: `pick` and `why`), `more`, `why`, `skip`.
Words in braces come from the pack's `words` or from earlier answers; `{Subjects}` starts with a capital.

Trial 6 fixes (11 November 2026, `docs/design/2026-11-08 Trial 6 fixes (numbered, for Daniel).md`): fixes 1 to 12 and
15 to 19 as written, 14 and 21 as changed, 13 and 20 dropped, 22 not built. A screen with `"each": "measure"` is asked
once for each chosen measure (`{each_measure}`, `{each_unit_name}` from `unit_names`); `unit_from: "measure_pct"` offers
the measure's unit or per cent; `nd_show` is shown after the "not sure" answer. Pack fields used by the fixes:
`holder_diff_options`, a measure's `sample` and `sample_of`, a given form's `replaces`, `usual_name`, `vehicle_is`,
`give_q` and `live`, and the words `welfare_check`, `falls_ill`, `lost_item` and `repeat_eg`.

Power: two-sided t test at 5%, 80% power, noncentral t integrated in the page; checked by the walk against SciPy
(d = 2.38 at 4 a side, 2.79 at 2.5%, 1.10 at 14).
