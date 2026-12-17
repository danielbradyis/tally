# Tally session tester

Copied from `tally/tools/trial-player/` on 10 November 2026 and independent of it: changes here never touch the trial
player, and changes there never reach this folder. A trial tool, not the program.

Trialists open one page on their PC, go through the question screens, comment, and send back one results file. Daniel
changes a session by sending a new **session file**; the page is never rebuilt for that. Only data come back: no audio,
no video, no screen recording.

- Build: `node tools/session-tester/build.mjs` in `tally/` writes `tools/session-tester/out/trial.html` (not in Git).
- Open: double-click `out/trial.html`. With no session file opened, it runs the built-in `questions.json` with the
  packs in `packs/`, listed alphabetically (`?pack=<id>` picks one; otherwise a chooser).
- Test: `node tools/session-tester/test/walk.mjs <pack> [walk.json]` clicks through one study (as in the trial player);
  `node tools/session-tester/test/walk.mjs --session` (the same as `test/session.mjs`) runs the session file checks;
  `node tools/session-tester/test/keyboard.mjs [pack]` walks a whole session with the keyboard alone (job P, 11 November
  2026: every answer reached with Tab, focus placed, visible and not hidden by the band, every tile named; WCAG 2.2 AA).
  `test/load.mjs` loads `stats.js` and the outside-check scripts into one sandbox, as the page does, for the node tests.
- The page makes no network requests. Its content security policy allows nothing outside the page, so a session file
  cannot load anything. Fonts are the computer's own (Segoe UI on Windows).

## What the trialist sees

1. **First screen**: the title and notice from the session file, a participant code (not a name), Start, and
   "Open a session file" (also on the last screen).
2. **Sections and screens** as the session file sets them, drawn exactly as the trial player draws them, apart from the keyboard and screen-reader attributes the tester alone has.
3. **The lower band**, always open on every screen and tied to the screen on view: the comment box, a faint optional
   tap (clear, unsure, uncomfortable), "Unclear" and "Confusing" (they record the words the trialist has highlighted in
   the question), "Save results" and "Next anyway" (moves on without an answer; recorded).
4. **The usability scale**: the System Usability Scale, the standard ten statements rated 1 to 5 and scored 0 to 100
   (Brooke, J. (1996) "SUS: a quick and dirty usability scale", in Usability Evaluation in Industry, Taylor and Francis).
5. **The last screen**: the text from the session file, "Save results", "Copy all" and the email address.

## Session files

A session file is the `questions.json` format plus a `settings` block, and it may carry its own `packs`.

- Opening one checks it first. On any problem the page shows one plain sentence and keeps the session file it had.
- It is kept in the browser, so closing and reopening the page carries on where the trialist was. Only the same page
  page in the same browser carries on; another browser starts empty (the first and last screens say so). Chrome and
  Safari share one store for every page opened from disk, so a copy in another folder carries on too. A run kept by a
  page built before 18 November 2026 (no "file" field) is moved aside on load, still kept and still in Save results, so
  a new trial never opens at an old run. A choice screen with only one answer ("Go on") moves on when it is clicked.
- Stefan's trial (17 November 2026): the build makes every source LF before fingerprinting its scripts (a CRLF
  checkout gave a blank page), and the file picker has no `.json` filter (a Mac greyed out the file; `SES.check` still
  checks it). A code typed before the session file is opened is kept, with no offer to save. "Start again" (band and
  last screen, after a question) keeps the code and the visits and starts a new run with its own answers, comments and
  usability scale; Save results then writes one scale block per run ("Usability scale, run N"). The numbers screen
  says first that it can be skipped.
- Each session file has its own run, kept under its own fingerprint, and opening another file loses nothing: a file
  opened before carries on where it was, and a new one starts with the participant code already typed. Save results
  and Copy all hold every file's run kept in this browser, oldest first, so a trialist sends one file (Daniel,
  18 November 2026). Copy all is tab-separated, so a paste into Excel fills the columns. A trial zip can hold one
  question set per file: `make-pack-session.mjs <pack> <out.json>` makes one from the built-in questions and a pack.
- It is untrusted: read as JSON only, checked (ids, types, lengths, no `__proto__`), at most 2 MB, and every text is
  escaped before it reaches the page.

| Part | What it holds |
|---|---|
| `settings` | `version` (shown on the first screen and in every results row), `title`, `notice` (first screen), `last` (last screen: the first paragraph is the heading), `email`. All text; a blank line starts a new paragraph. No other settings: no colours, fonts or spacing. |
| `sections` | In order. Each: `id`, `title`, and optionally `opening` (a tile before the section; leave it out for none), `sub`, `before` (dashboard tile text), `done`, and three switches: `dashboard` (false: no dashboard after this section), `stop` (false: its dashboard offers no "Stop here for now"), `lock` (true: once passed, the trialist cannot go back into it). |
| `screens` | In order within their section. Each: `id`, `section`, `type` (choice, multi, text, number, form, names, nod, summary, picture, number_can_do, stamp), `text`, and the other fields described in the trial player's README (`options`, `when`, `recommend`, `more`, `why`, `skip`). The ids `start`, `sus`, `finish`, `end` and ids starting `open_`, `dash_` or `sus_` are kept for the tester. |
| `packs` | Optional. A list of packs (each `id`, `name`, `words`, `features`, as in `packs/`). When present, only these packs are offered (one pack: no chooser). When absent, the built-in packs are used. |

The screens of the built-in questions name each other (for example `o_measures`, `q_main`); a session file built from
`questions.json` keeps those ids. A new screen with its own id works on its own, as in the example.

### Example: three screens, three sections (a format example, not a trial)

`examples/three-screens.json`:

```json
{
  "version": "example 1",
  "settings": {
    "version": "Three-screen example, 10 November 2026",
    "title": "Tally question trial",
    "notice": "Thank you for trying Tally's questions. Answer as if you wer ...",
    "last": "Thank you, that is everything. ...",
    "email": ""
  },
  "sections": [
    {
      "id": "s1",
      "title": "Your study",
      "before": "What you are studying",
      "opening": "Let's start light.",
      "done": "Your study is done."
    },
    {
      "id": "s2",
      "title": "Your question",
      "before": "What you want to find out",
      "opening": "Now, what you want to find out.",
      "done": "Your question is done.",
      "lock": true
    },
    {
      "id": "s3",
      "title": "The numbers",
      "before": "How many you have",
      "opening": "Last part: the numbers.",
      "done": "The numbers are done.",
      "stop": false
    }
  ],
  "screens": [
    {
      "id": "e_kind",
      "section": "s1",
      "type": "choice",
      "text": "What kind of study are you planning?",
      "options": [
        {
          "id": "exp",
          "label": "An experiment: I change something and measure what happens"
        },
        {
          "id": "obs",
          "label": "I observe or measure, without changing anything"
        },
        {
          "id": "nd",
          "label": "I don't know yet"
        }
      ]
    },
    {
      "id": "e_aim",
      "section": "s2",
      "type": "text",
      "text": "In a sentence, what do you want to find out?",
      "placeholder": "For example: does the new method change the result?"
    },
    {
      "id": "e_n",
      "section": "s3",
      "type": "number",
      "text": "Roughly how many {subjects} will you study?"
    }
  ],
  "packs": [
    {
      "id": "general",
      "name": "Any study",
      "field": "Example",
      "words": {
        "subjects": "subjects",
        "subject": "subject"
      },
      "features": {}
    }
  ]
}
```

`examples/sample-results.csv` is what a results file looks like: one automated walk of the full session (Psychology
experiment, participant code SAMPLE01), made by a script, not by a person.

`examples/full-session.json` is the full session: every question in `questions.json`, with all seven fields' packs
carried in the file. The trialist first chooses the kind of study closest to their own; the fields are listed
alphabetically, so none is put first.

## Results

"Save results" (in the band at any stage, and on the last screen) downloads one CSV file that opens in Excel
(UTF-8 with a byte order mark; a cell that starts like a formula is prefixed with `'`). "Copy all" copies the same text.

One row per screen visit (a visit: each time a screen comes into view), in the order they happened, then one row for
each scale statement (`sus_1` to `sus_10`, the answer 1 to 5) and `sus_score` (0 to 100, blank until all ten are
answered). Columns:

`participant, session_file, session_version, date_time` (when the visit began, the computer's local time)`, section,
screen, visit` (1 for the first visit to that screen, 2 for the second, ...)`, active_seconds, idle_seconds` (idle: no
mouse or keyboard input for 30 s or more, or the page hidden or closed; the whole gap counts)`, back, next,
next_anyway` (how the visit ended)`, answer` (as shown, at the end of the visit)`, answer_changed` (yes: an earlier
answer was replaced, or a different single choice was tapped during the visit)`, repeated_clicks` (the same button
clicked 3 or more times within 2 s, as Microsoft Clarity defines rage clicks)`, repeated_click_buttons, tap,
unclear_words, confusing_words` (several are separated by ` | `)`, comment` (the screen's comment, on the visits where
it was written or changed).

Recording is silent and never prompts. It listens for mouse and keyboard input only to tell active from idle time and
keeps no positions or keystrokes. Starting again or changing the field keeps the participant code and the visits.

## The outside check: test choice and made-up data (11 November 2026)

Part A of `tally/docs/design/2026-11-11 Test choice, dummy data and power in the session tester (plan for Daniel).md`
(approved by Daniel on 11 November 2026); part B, power by simulation, is described in the next section. After the usability scale, studies with a
measure get one optional screen, **Numbers for a made-up dataset**: a typical value, the usual lowest and highest (or
the ±), and the smallest difference that would matter, in the trialist's own unit. Blank boxes take the earlier
answers (`s_e_mean`, `s_e_pm`, `s_low`, `s_high`, `r_smallest`); still blank, illustrative numbers are used, and both
files say they are not the trialist's own and give no power statement. Typed boxes that are not plain numbers, a
negative spread or huge numbers are refused and not used. The setting `"numbers": "off"` in a session file hides the
boxes (for when the earlier numbers step is placed); the two file buttons stay. The screen is recorded like any other
(`numbers` row); nothing else that the trialist sees or that is recorded has changed.

"Save file 1" and "Save file 2" give `tally-<code>.txt` (prompt 1: the study read back, the dataset and a fixed reply
format, blind: no test name; the session recording last, under a line that says to ignore it) and
`tally-<code>-prompt2.txt` (Tally's row, test, reason, cautions, what the tester assumed, the results and the same
dataset, with a reply format per numbered result, then the power by simulation). Paste prompt 1 into an outside AI first, then prompt 2; record the
replies with `checks/record.mjs` into `checks/log.md`. The blind outside checks and their second checkers are kept in
`checks/outside-2026-11-11/` and `checks/outside-2026-11-12-g2/` (job G2: one folder per example pair, with the
replies and the scripts that recomputed them); `checks/2026-11-12 Choice logic review.md` reviews the choice logic
from the answers through `choice.js`, `engine.js` and `analyse.js` (`checks/choice-logic-2026-11-12/enumerate.cjs`). Example pairs from automated walks (participant T01, numbers
typed, so file 2 carries the power): mice, `examples/tally-T01-mice.txt` and `examples/tally-T01-mice-prompt2.txt`;
education, `examples/tally-T01-education.txt` and `examples/tally-T01-education-prompt2.txt`; sports with women and
men in the same teams (`test/sports-mixed.json`, C32 inside C38), `examples/tally-T01-sports-mixed.txt` and
`examples/tally-T01-sports-mixed-prompt2.txt`. The mice pair now shows C32 with sex as a term for the cages
("C38, then C32 with C35").

| File | What it does |
|---|---|
| `choice-map.md` | Which tester answer feeds which input of Tally's test choice, and which rows the questions can and cannot reach |
| `choice.js` | A copy of `decide()`, `recommendFor()`, `BUILT` and `NAMES` from `tally/source/web/wizard.js` lines 628 to 706, copied 11 November 2026 (wizard.js then last changed in 94d63314; `choice.test.mjs` checks on every run that the copy still matches), unchanged between its COPY markers; test names copied from `tally/source/web/lessons.json` the same day. Adds C32 (sex or a block allowed for without being tested: the additive model, 11 November 2026), C35 (ANCOVA, end allowing for start) and C38 (one value per holder), rows of the coverage table, never bare numbers; C43 (one reading for each whole holder) is set in `engine.js` |
| `numbers.js` | The numbers screen; `sdRough` and `sdFromSe` copied from `tally/tests/earlier.test.mjs` (11 November 2026); default share between holders and start-end link from the earlier numbers draft, section 4a |
| `dummy.js` | The dataset: Tally's `stats.js` rng (sfc32-v2), seed = FNV-1a of the participant code; values rounded when made. C32: sex and each block allowed for get a made-up effect (a stated share of the variation, a default flagged in file 2); without them the data are exactly as before |
| `strata.js` | Job N: the stratified tests (CMH, generalised CMH, van Elteren and its extension, stratified log-rank), the negative binomial model with an offset, and the model with the individual, the period and the condition |
| `analyse.js` | Tally's test on the dataset with `stats.js`; C38 holder means, medians or shares; C35 ANCOVA from `residualSS`; C32 the additive model (F from `residualSS`, each coefficient by a second route), with sex or a block as a term for the holders, or both sexes averaged inside each holder's value |
| `analyse.js` | Tally's test on the dataset with `stats.js`; C38 holder means or shares (means for scores and counts too since 12 November 2026); C35 ANCOVA from `residualSS`; C32 the additive model (F from `residualSS`, each coefficient by a second route), with sex or a block as a term for the holders, or both sexes averaged inside each holder's value |
| `power.js` | Power by simulation, for file 2 only (next section) |
| `session.js` | Session files: reads, checks and stores them (runs before `engine.js`) |
| `sexgender.js` | The sourced wordings for sex and gender and their rules (section "Sex and gender in studies with people") |
| `scope.js` | Who the result applies to, and the cautions about measuring (job M) |
| `conduct.js` | An early look, losses and who knew (section "How the study is run") |
| `prompts.js` | The two files. The dataset and results name the sides by neutral codes (side A, B, C); the typed names, the measure and the kind of study appear only inside the fenced STUDY block, and no typed text can close a fence or fake the ignore line |
| `observed.js` | Job K: studies where nothing is given on purpose (the choice, the dataset, the analysis, power and precision); see "Nothing given on purpose" below |
| `engine.js` | One separate block, "the outside check", and five one-line hooks (the screen in the flow, render, bind, the two buttons, the answer text) |

Tests, from `tally/` after building: `node --test tools/session-tester/test/choice.test.mjs` (copy against
`wizard.js` over 207,360 combinations, the map, C32, C35 and C38), `dummy.test.mjs` (same seed, same data; moments of
10,000 values; samples against SciPy), `analyse.test.mjs` (every test the tester can choose against SciPy 1.18.1 and
statsmodels 0.15.0), `prompts.test.mjs` (prompt 1 names no test; same dataset in both; injection; safe names), and
`power.test.mjs` (next section), and
`node tools/session-tester/test/outside.mjs` (24 walks to both files: the seven packs and every walk named in this
README, then the fifteen test files `choice`, `dummy`, `analyse`, `power`, `prompts`, `tied`, `sexgender`, `sexsd`,
`units`, `family`, `jobm`, `conduct`, `strata`, `blind` and `session-pack`, then `session.mjs` and `keyboard.mjs` in a browser; the walks mice-done, mice-mixed and mice-m leave the boxes blank and get no
power statement, the others type numbers, so their file 2 carries the power). The references are remade with `node tools/session-tester/test/make-fixtures.mjs` and
`python3 -I tools/session-tester/test/make_refs.py`; the known answers are in `test/fixtures/`.

## Sex and blocks allowed for (C32, 11 November 2026)

Daniel found that the trialist's answer "Sex is taken into account" changed nothing in Tally's choice. Fixed in the
tester only (Tally's own `decide()` is unchanged until Daniel says so). When sex is to be taken into account, or
the answers name a block (more than one delivery, repeat, start day, place, person measuring, measuring day or
place, or the litter), Tally's choice is now the additive model: the sides with each of these as a further term and
no interaction, with the start value as one more term where there is one (C35), and on one value per holder where
they share (C38). The full rule, each design, the evidence and what is still ignored (counts, scores, yes or no,
times, categories: no method in Tally) are in `choice-map.md`, section "C32". File 2 names the model, its
assumption (the same effect in both sexes, not tested), the size of the made-up sex effect and that it is a
default of the tester; file 1 is blind as before. Checked against statsmodels and SciPy (below).

## Tied to one side: no test (12 November 2026)

When what is given belongs to one room, repeat, delivery, start day, person, measuring day, time or place, or lot
only, and it cannot be split (the answers "needs one of its own" with "We cannot do that" or "Not sure"; in a done
study, "each had only one"), the treatment cannot be told from that room, day or person. The screen already said
"Tally cannot give a fair comparison"; the tester still gave a test, a p value and a power. Since 12 November 2026
(Daniel's decision on item 1 of the audit) it gives none. File 2 and the screen `r_number` describe the readings
by side, marked as not separable from what they are tied to, with the reason, and show the better set-up (both
sides inside every room or day, drawn at random; or several places on each side with the place as the unit; for
studies with people, a stepped wedge in words) with its power from the trialist's own numbers, through the same
power code. The rule, the partial cases, the sources and what is not done: `choice-map.md`, "Tied to one side".
Example pair: `examples/tally-T01-psychology-tied.txt` and `examples/tally-T01-psychology-tied-prompt2.txt`
(walk `test/psychology-tied.json`). Tests: `node --test tools/session-tester/test/tied.test.mjs`; references
remade with `node tools/session-tester/test/make-tied-fixtures.mjs` and
`python3 -I tools/session-tester/test/make_tied_refs.py`.

## Sex and gender in studies with people, and the weaker comparison (12 November 2026)

From `tally/docs/research/2026-11-11 sex and gender/Report.md`. Psychology, education and sports ask which sex
(`o_sex`), then what the study needs to know (`h_concept`: sex, gender, both as two questions, neither), how old
those who answer are (`h_age`), and which wording the form will use (`h_form`): each sourced wording with its
words, its source and who objects to it, so Tally takes no side. For under 16s with a gender question, `h_seen`
asks who can see an answer and warns about outing. Cells have two more answers for the donor's sex. File 2 gains
the block SEX AND GENDER (the choices, the rule for small categories, the rule for shared tables, the cautions).
`sexgender.js` holds the wordings and the rules; `choice-map.md`, "Sex and gender in studies with people", has
the table, the choices and what is not done (the power option for one sex more variable is built since job 2c,
below; the "extra animals in the more variable sex" option is not).

The stub of "Tied to one side" is filled: with a start value on both sides, in a study with people where one
place on each side is the only thing tied, file 2 gives two more described figures under the label "Comparison
with an assumption that cannot be tested", and still no test. Example pair:
`examples/tally-T01-psychology-weaker.txt` and `examples/tally-T01-psychology-weaker-prompt2.txt` (walk
`test/psychology-weaker.json`). The lot screen `x_s_lot` now says the comparison is fair when several holders on
each side are compared, and unfair only with fewer than two a side. Tests:
`node --test tools/session-tester/test/sexgender.test.mjs` (8 tests); references remade with
`node tools/session-tester/test/make-weaker-fixtures.mjs` and
`python3 -I tools/session-tester/test/make_weaker_refs.py` (statsmodels 0.15.0).

## Strains, the second thing, age, the amount and unequal sexes (job L, 12 November 2026)

Audit items 10, 14 and 16 and gap 7. Six new screens, words proposed for Daniel: `q_line` (several strains, lines,
kinds of cell or stages: is the question whether what is given acts differently in each), `q_second_n` and
`q_second_mix` (the second thing's versions, and whether every combination is used), `q_allow_age` and
`q_allow_other` (is age, or the typed thing, recorded for each one), `s_amount_who` (who decides how much each one
gets). The read-back says what was answered. The analyses (strain as a term or as the second thing, the second thing
with up to 6 levels, age as a straight-line term, two things with a start value, the amount's cautions) and the
made-up data are in `choice-map.md`, "Strains, the named second thing ...". Unequal numbers of females and males are
now used in the made-up data and the power, and "What your study can show" uses the two side sizes as they are.
Example pairs: `examples/tally-T01-mice-lines*.txt`, `examples/tally-T01-mice-second*.txt`,
`examples/tally-T01-psychology-second*.txt` (from the full run, numbers 25, 15 to 35, smallest 6). The earlier example pairs were made before job L and are left as they were: walked again today, those whose walk ticks age (education, psychology, sports-mixed) now get age as a term, because the walk answers the new age screen with its first answer. Tests: `node --test tools/session-tester/test/l.test.mjs`; references
remade with `node tools/session-tester/test/make-l-fixtures.mjs` and `python3 -I tools/session-tester/test/make_l_refs.py`.

## Stratified tests, holders in a crossover, three in turn, exposure (job N, 12 November 2026)

Audit item 6 and gaps 6, 8 and 9. Sex or a block is now allowed for with every kind of result, not only numbers:
a yes or no by the Cochran-Mantel-Haenszel test (C62; generalised for three sides or a category), a count or a score
by van Elteren's stratified rank test (C63; also on one median per holder), a time until by the stratified log-rank
test (C64). A crossover with shared holders takes one value per holder under each condition, then the paired test
(at least 3 holders for the t test, 6 for Wilcoxon). Three or more conditions in turn: a number by the model with
the individual, the period and the condition (C16); a score, count or yes or no by Friedman or Cochran's Q with a
caution. Counts over unequal time or area (C55, a negative binomial model with an offset) and a time until allowing
for a measured value (a stated sentence) are reached only when the fact is given, as no question asks it. Holders
with a time or a category are refused with the Statistics policy's sentence (8a). Every choice was made by two
independent subagents (`pipeline/tally-v1/QUESTIONS.md`); the table, the sources and what is not done are in
`choice-map.md`, "Job N". The methods are in `strata.js`.

Tests: `node --test tools/session-tester/test/strata.test.mjs` (25 tests; 21 cases against SciPy 1.18.1 and
statsmodels 0.15.0). References remade with `node tools/session-tester/test/make-strata-fixtures.mjs` and
`python3 -I tools/session-tester/test/make_strata_refs.py`. Walks with example pairs: `psychology-in-turn`,
`sports-teams-turn`, `psychology-rating-sex`, `mice-surv-sex` (`examples/tally-T01-<walk>.txt` and
`-prompt2.txt`).

## Several places on each side, the place the unit (job D, 12 November 2026)

When what is given needs a place of its own (a school, a room) and there are several places on each side, each place
counts as one: the screen `s_place_n` asks how many places on each side, and the dataset, the test (C38, with C32 or
C35 where they apply) and the power follow, through the holder machinery. Fewer than two places a side stays "tied to
one side". Rules and what is not done (three or more sides, places shared by both sides, a crossover): `choice-map.md`,
"Several places on each side". Example pair: `examples/tally-T01-education-places.txt` and
`examples/tally-T01-education-places-prompt2.txt` (walk `test/education-places.json`, 3 schools a side); walk
`test/mice-places-done.json` (4 rooms a side, a finished study with cages inside). Tests: `tied.test.mjs`, "job D".

## One sex more variable (job 2c, 12 November 2026)

When the made-up data have a sex column and a number or a score (no crossover), the numbers screen asks whether one
sex is more variable (`sexsd`; off by default). The more variable sex gets 1.73 times the other's spread in the
dataset (`dummy.js`) and the power (`power.js`); a two-way analysis with sex as a second thing uses one variance per
sex (`analyse.js`, `twowayBySex`); file 2 gives the power at the alternatives and the Neyman split of the sexes (job
M). Rules and sources (Drobniak and others 2024): `choice-map.md`, "One sex more variable", under "Sex and gender in
studies with people". Example pair: `examples/tally-T01-mice-sexsd.txt` and `examples/tally-T01-mice-sexsd-prompt2.txt`
(walk `test/mice-sexsd.json`). Tests: `node --test tools/session-tester/test/sexsd.test.mjs` (13 tests, against
statsmodels, SciPy and an independent NumPy simulation); references remade with
`node tools/session-tester/test/make-sexsd-fixtures.mjs` and `python3 -I tools/session-tester/test/make_sexsd_refs.py`.

## Job M: direction, earlier numbers, measuring, who it applies to, could fewer do (12 November 2026)

Audit items 13, 17, 18, 19 and 20. The direction is read back as an expectation with a two-sided test; power counts
the stated direction. A spread from earlier numbers with an n is planned at its upper 80% limit (Browne 1995), with
the power at the spread itself beside it; an unmarked ± is read as SE and said so, with a figure at the SD reading.
Several people measuring every one, the order of measuring, time of day, who gives it and lots get the right term
or a caution (`scope.js`); a set order holder by holder, each holder on one side, is tied to the side. The read-back
says who the result applies to. "What your study can show" speaks in the trialist's unit when it can; "Fewer might
do: show me" gets a number in file 2, by simulation; one sex more variable gets the Neyman split. Rules, sources
and what is not done: `choice-map.md`, "Job M". Tests: `node --test tools/session-tester/test/jobm.test.mjs`;
references remade with `python3 -I tools/session-tester/test/make_jobm_refs.py`. Example pair:
`examples/tally-T01-mice-m.txt` and `examples/tally-T01-mice-m-prompt2.txt` (walk `test/mice-m.json`, numbers left
blank so the earlier answers are used).

## Several main results and three or more sides (11 November 2026, build job E)

Audit items 4 and 5. With several main results the tester tests each with its own test and joins them by the
trialist's rule: Holm across them when one change is enough (or not sure), all at 5% when all must change; the
results shown as well are tested, corrected among themselves and labelled secondary. With three or more sides,
different amounts give each against the side without it (Welch t with Holm) and other things give every pair
(Games-Howell for numbers; Holm on pairs otherwise); the overall test is still given. Power is that of the
comparisons or the family, as file 2 says figure by figure. The rules, the sources and what is not built (a trend, and
several main results with three or more sides): `choice-map.md`, "Three or more sides" and "Several main results";
the questions proposed to Daniel: `tally/docs/design/2026-11-11 Several results and three or more sides (proposal
for Daniel).md`. Example pairs: `examples/tally-T01-mice-several.txt` with `-prompt2.txt` (walk
`test/mice-several.json`) and `examples/tally-T01-silkworms-amounts.txt` with `-prompt2.txt` (walk
`test/silkworms-amounts.json`). Tests: `node --test tools/session-tester/test/family.test.mjs` (every number against
SciPy 1.16.3 and statsmodels 0.15.0, Games-Howell from `scipy.stats.studentized_range`, Dunnett as a cross-check,
the false-alarm rate of each family, and the power against an independent NumPy simulation); references remade with
`node tools/session-tester/test/make-family-fixtures.mjs`, `python3 -I tools/session-tester/test/make_family_refs.py`
and `python3 -I tools/session-tester/test/make_family_power_refs.py` (about 8 minutes).

## Litters, pools and readings for a whole holder (12 November 2026)

Audit items 2 and 3, both critical. When the mother, the father or both parents get what is given (`s_parent`), each
litter (or father) counts as one, not each offspring: a new screen `s_parent_n` asks how many parents get it. When
the main result is read for a whole holder (`s_groupmeas`), each holder counts as one; when readings are pooled
(`s_pool_*`), each pool counts as one, or the holder when the pools sit inside shared holders. The read-back, the
picture (one box per litter), "what your study can show", the dataset (a litter or father column, or one row per
pool or holder), the test, the power and both files follow. Counting the offspring instead gives false alarms in
21% to 35% of studies in place of 5% (the tester's check against NumPy). Answers not given get their own power
figure ("if a parent gets it", "if it is taken for each", pools of 2, 3 and 5; for pools, an optimistic figure with
the spread of single subjects). The rule, the evidence and the choices: `choice-map.md`, "Litters, pools and
readings for a whole holder". Example pairs: `examples/tally-T01-mice-litter.txt` with `-prompt2.txt`,
`examples/tally-T01-mice-pool.txt` with `-prompt2.txt`, and `examples/tally-T01-mice-whole.txt` with `-prompt2.txt`
(walks `test/mice-litter.json`, `mice-pool.json`, `mice-whole.json`; `mice-undecided.json` leaves the parent and the
pool size undecided). Tests: `node --test tools/session-tester/test/units.test.mjs`; references remade with
`node tools/session-tester/test/make-units-fixtures.mjs` and `python3 -I tools/session-tester/test/make_units_refs.py`.
## Nothing given on purpose (job K, 12 November 2026)

Until now the tester stopped when the trialist answered "No, all are treated the same". It now follows the study:
the question screen (`q_aim`) offers five answers (do some differ from others; does it go with something
else; how much does it vary; not sure; own words), then asks which groups (`n_groups`) or what it goes with
(`n_pair`, then `n_same`, F74), or after the describing question the register's lines F72 and F73 (`n_fixed`,
`n_share` with the nod `n_share_nod`). Every new word is a proposal for Daniel. `observed.js` makes the dataset, chooses the analysis
(rows 21, 23, 28 to 33, 39; groups through the usual rows, C38 and C32; the refusal 37), runs it with `stats.js`,
and gives power by simulation, or precision where agreement or a description has no test. Nothing in Tally's
text on these routes claims cause: nothing was given at random (STROBE explanation, item 20; JAMA's rule on causal
language). The table, the choices and what is not done: `choice-map.md`, "Nothing given on purpose"; the decisions:
`pipeline/tally-v1/QUESTIONS.md`, job K.

Walks: `test/mice-strains.json` (two strains, one strain per cage), `psychology-relate.json` (a rating with a
questionnaire total), `psychology-agree.json` (two people measuring), `psychology-share.json` (a category against
2:1:1), `cells-fixed.json` (viability against a set value, one value per plate), `silkworms-share.json` (a yes or no
against 3 to 1 with rearing boxes: refused and described), `sports-sex.json` (women and men in the same teams: paired
by team). Example pairs: `examples/tally-T01-<walk>.txt` and `-prompt2.txt` for each. Tests:
`node --test tools/session-tester/test/observed.test.mjs`; references remade with
`node tools/session-tester/test/make-observed-fixtures.mjs`, `python3 -I tools/session-tester/test/make_observed_refs.py`
and `python3 -I tools/session-tester/test/make_observed_power_refs.py` (SciPy 1.18.1, statsmodels 0.15.0).

## Power by simulation (part B, 11 November 2026)

Step 6 of the same plan (approved by Daniel on 11 November 2026), after the Statistics policy, section 3
(`tally/docs/design/2026-11-02 Statistics policy.md`). `power.js` makes up 1,000 studies per figure with `dummy.js`
(the generator of the dataset: same sides, sizes, holders and rounding) and runs each through `analyse.js` with the
test `choice.js` picked. Power is the share with p below 0.05 (two-sided) when the effect is the smallest difference
that would matter, in the direction of the question. It is planned from the numbers and the design only, never from
the dataset's own result. File 2 gains a block **POWER BY SIMULATION** with numbered figures (P1, P2, ...):

- power at the smallest difference that would matter, and in plain words ("about 8 times in 10");
- the false-alarm rate with no effect (the null run);
- power at 0.75 and 1.5 times the spread (the policy's range when nothing better is known);
- with holders, power at the low and high end of the cautious range for the share between holders; with two readings
  of one (both sides on each, or a start reading), the same for how closely the readings follow each other. The
  ranges are those of the earlier numbers draft, section 4a (`numbers.js`, `defaults()`);
- with sex or a block allowed for (C32), power if it matters not at all, or twice as much as the default share;
- a curve over seven sizes of the difference (0.25 to 2 times the smallest that matters; on to 3, 4, 6 and 8 times
  while 80% is not reached);
- the smallest difference found in 80 of 100 studies, read off the curve (straight line on the probit scale);
- the seed (derived from the dataset's seed, so no made-up study is the dataset), the rule that gives each made-up
  study its seed, the generator (`stats.js` rng, sfc32-v2), the number of studies and the Monte Carlo standard error.

A power of 0% or 100% is given as a fault in the plan, with no figure. No power statement is made, and the file says
why, when the numbers are illustrative (a box left blank), when no test was run, when the study has one side, and
for categories (no smallest difference is asked). File 1 stays blind: it has nothing of this.

**The page stays responsive.** "Save file 2" works the power out in slices of 40 thousandths of a second, shows the
progress under the boxes, then saves; pressing again with the same answers saves at once. **The cap:** 1,000 studies
per figure. The first studies are timed; when the test is slow at this size (exact rank tests, large tables) the
number is cut in steps of 50, to no fewer than 100, aiming at about 20 seconds (a forecast from the first studies: large cases took 27 to 40 seconds, so up to
about 40 seconds), and the file says so and gives
the larger error. Slower still, the ranges are left out; slower again (more than about two minutes at 100 studies),
no power statement is made. A cut number depends on the computer's speed, so such a file can differ between
computers; with 1,000 studies the same session always gives the same figures.

With three or more sides, the power is that of the comparisons or the family, as file 2 says figure by figure
(section "Several main results and three or more sides"). The effect is simulated in one direction and tested two-sided; since job M (12 November 2026) only results in that direction count as found, with two sides.

Checks, `node --test tools/session-tester/test/power.test.mjs` (4,000 studies per case, agreement within three Monte
Carlo standard errors; references in `test/fixtures/power-refs.json`, remade with
`python3 -I tools/session-tester/test/make_power_refs.py`, SciPy 1.18.1, statsmodels 0.15.0):

| Case | Reference | Sizes checked (from the table in `tally/docs/design/2026-11-11 Can and cannot show, ideal design (proposal).md`) |
|---|---|---|
| Two sides | statsmodels `TTestIndPower` | 26 and 64 a side (80%), 34 and 86 (90%) |
| Both on each one (paired) | statsmodels `TTestPower` | 15 and 34 pairs (80%), 19 and 44 (90%) |
| Three sides | statsmodels `FTestAnovaPower`, with 1.5 points allowed because Tally runs Welch's ANOVA; and a NumPy simulation of Welch's ANOVA | 22 and 53 a side (80%), 28 (90%) |
| One value per holder (cage means) | SciPy noncentral t on the holder means; and a NumPy simulation | 11, 27, 9 and 7 holders a side (80%), 15 (90%) |
| End allowing for start (ANCOVA) | a NumPy simulation with the F test written from residual sums of squares | 20 a side |
| The 80% sensitivity | SciPy noncentral t (the formula of `engine.js` `detectable()`): 1.100 SDs at 14 a side | 14 a side |
| Sex allowed for (C32, the additive model) | SciPy noncentral t on the residual degrees of freedom (SD within a sex); and a NumPy simulation with least squares written from `lstsq`, with and without a start value | 22 and 52 a side (80%), 30 (90%); 10 and 14 holders a side with the sexes in separate holders |
| Sex ignored (what the tester did before C32) | the same NumPy data through Welch's t test: 75.6% against 82.7% allowed for, false alarms 2.7% | 22 a side |
| False-alarm rate | at or below 5% within the error, and against the NumPy null runs | all simulated designs |

Not checked against an outside tool: power for scores, counts, yes or no and time until an event (they use the same
simulation, and their tests are checked in `analyse.test.mjs`, but no power reference was made for them).

## How the study is run: an early look, losses, who knew (build job F, 12 November 2026)

Audit items 7, 8 and 9. `conduct.js` turns the answers about an early look (`s_interim` and the new screen
`s_interim_what`, a proposal for Daniel), losses and exclusions (`s_drop`, `r_missing`, `r_other_excl`,
`r_excl_link`, `r_removed_data`, `r_stop`) and how the sides were formed and who knew (`r_pick`, `r_pick_done`,
`r_order`, `r_conceal`, `r_codes`, `r_analyst`, `r_carers`, `r_aware`, `o_chosen`) into: a planned look with an
O'Brien-Fleming-type boundary, run on the dataset and in the power; the expected losses in the dataset (column
`status`), the complete-case analysis with counts by side, and a sensitivity analysis fixed in advance when losses
could be linked to what is given; and the cautions and the wording of the result when the sides were not drawn at
random or someone knew. File 2 gains the block HOW THE STUDY IS RUN with numbered lines L1, L2, ..., and power
figures for none lost, one lost a side, no look, 0.05 at each look, stopping and the expected number used. Rules and
sources: `choice-map.md`, "How the study is run". Example pairs: `examples/tally-T01-mice-conduct.txt` and
`examples/tally-T01-mice-conduct-prompt2.txt` (walk `test/mice-conduct.json`: a look that may stop, 2 lost, losses
possibly linked, sides chosen by hand, the measurer knows); `examples/tally-T01-psychology-conduct.txt` and
`-prompt2.txt` (walk `test/psychology-conduct.json`: a look for safety only, losses not known, answers of people who
stop removed, participants know). Tests: `node --test tools/session-tester/test/conduct.test.mjs` (18 tests: every
number against SciPy and statsmodels, the look rule against a NumPy simulation of 200,000 studies, power with
losses against statsmodels); references remade with `node tools/session-tester/test/make-conduct-fixtures.mjs`
and `python3 -I tools/session-tester/test/make_conduct_refs.py` (SciPy 1.18.1, statsmodels 0.15.0).

Trial 6 fixes ported (19 November 2026, `docs/design/prototype-2026-11-18/trial-1-daniel-2026-11-19/faults.md`
section E task 1): fixes 1 to 12, 14 to 19 and 21 that Daniel approved on 11 November (`docs/design/2026-11-08 Trial 6
fixes (numbered, for Daniel).md`) are now in this folder's `questions.json`, `engine.js` and `packs/`, taken from
`tools/trial-player/`, with every later tester screen kept. New screen fields: `"each": "measure"` (one copy per
chosen measure, ids `o_unit_0`, `o_unit_1` and so on), `unit_from: "measure_pct"`, `nd_show`, and `unit_names` at the
top of the file. New pack fields: a measure's `sample` and `sample_of`; a given form's `replaces`, `replaces_eg`,
`usual_name`, `vehicle_is`, `give_q` and `live`; `holder_diff_options`; the words `welfare_check`, `falls_ill`,
`lost_item` and `repeat_eg`. Check: `node --test tools/session-tester/test/trial6-fixes.test.mjs` (one test per fix).
