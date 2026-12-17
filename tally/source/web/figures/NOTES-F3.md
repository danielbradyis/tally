# Figures block F3, part 1: notes (18 November 2026)

Branch `claude/tally-figures-f3`. Code: `graphs.js` (new). Tests: `tally/tests/figures/graphs.test.mjs` (in `npm test`).

## How to test
- In `tally/`: `npm test` (all), or `node --test tests/figures/graphs.test.mjs` (this block only).
- Golden SVGs: `UPDATE_GOLDEN=1 node --test tests/figures/graphs.test.mjs` rewrites `tests/figures/golden/graph-*.svg`.
- Reference numbers: `python3 tests/figures/make-graph-refs.py` (NumPy 2.5.3, SciPy 1.18.1) rewrites `refs-graphs.json`.

## Layout
- `F.graphs.dots | box | violin (fig, data, look)` -> `{ ok, svg, numbers, layout, frame, warnings }` or `{ ok: false, reason }`.
- data: `{ groups: [{ name, values }], yTitle, xTitle, desc }`. Raw values in; every summary computed by `stats.js` (TF-D-5). Load `stats.js` before `graphs.js`.
- Reasons (codes, no words): bad-input, no-data, too-many-groups, too-many-values (over 200,000), not-finite, option-not-allowed, log-not-above-zero, axis-range, too-small. Warnings: empty-group, too-few-values, outside-axis, no-spread, points-thinned (over 20,000 values: an even pick by rank is drawn, extremes kept; summaries use every value).
- Element ids: `points`, `summary` (mean or median line; box and median; violin outline), `interval` (CI, SD or quartile line; whiskers).

## Choices (each with its reason)
- dots: options.average mean (default) or median; options.intervals ci95 (default, TF-C-3), sd, quartiles (median only), none. SEM refused (PLOS Biology: SD or CI, not SEM); mean with quartiles and median with CI or SD refused as mismatched.
- One value: average drawn, no interval, warning. Box asks for 5 values before it stops warning (a five-number summary).
- box: Tukey (1977) whiskers to the furthest value within 1.5 IQR of the box, quartiles type 7 (as stats.js, NumPy, R); no fill; every point drawn over it, values beyond the whiskers stay ordinary points (no extra outlier mark, so nothing is shown twice).
- violin: Gaussian density, Silverman's bandwidth (stats.bandwidth), 128 heights, trimmed to the data range; one density scale for all groups (equal areas); no outline when all values are tied.
- One point look per figure: if any group's points overlap, every group takes the strongest treatment (see-through over open over solid), so groups look alike.

## What is checked
- 42 tests; `npm test` 193 pass; `npm run test:tester` 365 pass, 4 skipped.
- code-security-reviewer, one round: FAIL on size limits (1,000,000 values froze over a minute, 135 MB SVG); fixed with the caps above and a regression test. Escaping, input checks, no dynamic code: PASS. No second round run.
- Mean, 95% CI (t), SD, median, quartiles, whisker ends, KDE bandwidth and density at every drawn height against NumPy and SciPy (`refs-graphs.json`), to 1e-9 or better.
- Geometry by numbers (marks at scale positions; points beside the mark or inside the box; outline width = density x one scale); edge cases: empty, one value, tied, 200,000 values, NaN and Infinity, bad types, escaping of hostile text.
- Not checked: Chromium render of the new goldens by test (seen by eye only); R output (TF-R-2).

## Not done in 7.2, in order, for the next session
1. dots options: interval place over and behind (TF-S-6; only beside is built), interval shapes, `by` (marked by sex or block), `spread: columns` (dot histogram).
2. holder, paired, diff, bar-dots, bar, histogram, ecdf, scatter, bland-altman, dose, survival, share-bar, share-stack, pie, time, combo, effects, qq, resid-hist, resid-fit.
3. Add the new goldens to `browser.test.mjs` (true size and overlap check in Chromium).

# Part 2 (18 November 2026, branch `claude/tally-figures-f3b`); this list of what is left replaces part 1's
Code: `graphs-more.js` (new; load after `graphs.js`, which only gained `F.graphs.parts`). Tests: `tests/figures/graphs-more.test.mjs`; refs `make-graph-refs-2.py` -> `refs-graphs-2.json`; sheet `node tests/figures/make-sheet-f3-task2.mjs` -> `golden/sheet-f3-task2.png`.

## Done
- dots: `style.interval { shape, place }` (7.1); place beside (default; with no new option the output is task 1's, byte for byte), over (centred, points see-through with whole outlines, marks on top), behind (a light band and a mean line 1 mm wider than the points: a thin line was hidden by the points on the sheet; the shape does not apply behind). Shapes caps, bracket, gap, cross, diamond, slim, from signatures v2 `sig2.js`.
- dots `by`: data `groups[].by[]` (text per value); colour and shape per level, a key above the plot; more than 4 levels refused (`too-many-levels`): a 5th would repeat a shape, leaving colour as the only cue.
- dots `options.spread: 'columns'`: Wilkinson (1999) dot-density stacks; ties exact, no point moves more than half a point; other values of `options.spread` refused.
- holder: `groups[].holders[{ name, values }]`; a column per holder, large mean mark, side mean and interval from holder means (n = holders). TF-N-4 enforced: a holder with under 2 values is refused (`too-few-in-holder`). At most 500 holders.
- paired: lines per individual, bold mean line, no per-side interval (option refused); `numbers`/`differences` returned. `unequal-pairs`, `too-few-sides`.
- diff: unpaired = each side minus the first, Welch 95% CI (stats.welch), no points; `paired: true` = the differences as dots with mean and paired-t CI. Dashed zero line (element `zero`). Only mean with 95% CI allowed.
- New element ids: `holders`, `lines`, `zero`, `legend`. New codes: too-many-levels, too-few-in-holder, too-few-holders (warning), too-few-sides, too-many-sides, unequal-pairs, too-many-holders.

## Checked
- 49 new tests; `npm test` 242 pass. code-security-reviewer, one round: FAIL on extreme finite values (1.7e308) throwing in unpaired diff; fixed (refused as not-finite in diff, dots, holder) with a regression test; escaping, size limits, no script: PASS. Welch and paired CIs against SciPy 1.18.1 `ttest_ind(equal_var=False)` and `ttest_rel` (1e-9); holder means, SD, CI, median, quartiles against NumPy 2.5.3. Geometry by numbers (placements give equal heights; beside touches no point; over covers no point whole; columns spacing). Edge cases, escaping, 200,000 values.
- Sheet seen by eye; behind fixed after it. Not checked: R; Chromium overlap test of the new goldens.

## Minimum values (for the owner)
- Set by the specification and enforced here: holder, 2 values per holder (TF-N-4). Box (5) and violin (offered from 10, suggested from 50, TF-N-2) are suggestion bands for the graph chooser, not drawing rules; the drawing only warns (`too-few-values`), as part 1. Not invented: no minimum for paired or diff.

## Left, in order
1. `model.js`: accept `style.interval { shape, place }` (validation drops it today). Legend wording "bracket: 95% CI" and placement (TF-E-8, words, F4).
2. holder row 4b (female and male marks per holder); paired `by: order` (crossover colours); paired with the differences beside (`second`).
3. bar-dots, bar, histogram, ecdf, scatter, bland-altman, dose, survival, share-bar, share-stack, pie, time, combo, effects, qq, resid-hist, resid-fit.
4. Add all goldens to `browser.test.mjs` (true size and overlap in Chromium). Note: the build plan puts `holder` in F8; it is built here because the brief asked.

# Part 3 (18 November 2026, branch `claude/tally-figures-f3c`); this list of what is left replaces part 2's
Tests: `tests/figures/model-f3.test.mjs`, `graphs-f3c.test.mjs` (in `npm test`); `browser-f3.test.mjs` (in `npm run test:figures-browser`, checks every `graph-*.svg`); refs `make-graph-refs-3.py` -> `refs-graphs-3.json`; sheet `node tests/figures/make-sheet-f3-task3.mjs` -> `golden/sheet-f3-task3.png`.

## Done
- A. `model.js`: optional `style.interval { shape, place }` (shape may be null; both keys required), and `options.average` (mean, median), `intervals` (ci95, sd, quartiles, none) and `spread` (columns) refused with `bad-value` outside those lists. Lists exported as `F.model.INTERVAL` and `OPTION_VALUES`, tested equal to the drawing code's. Options not yet drawn (marks, bar, fit, band, ratio, second) keep the general word check: no list invented before the graph exists. `data.by` already took an id (sex, block, order).
- B. Chromium check of all F3 goldens: true size, text widths, no label overlap or outside, and each must-see shape (summary, interval, holders, zero) topmost over at least 50% of its painted area (10% when drawn behind). A self-test proves it catches each fault.
- C. `paired` with `data.by` (row 2b, crossover): one text per individual; colour, dash and point shape per level, key above the plot, at most 4 levels; `byLevel` gives each level's differences with paired 95% t CIs. Without `by`, task 2's output byte for byte.

## Checked
- `npm test` 253 pass; browser 3 pass. Crossover differences and CIs against SciPy 1.18.1 (NumPy 2.5.3) `ttest_rel(...).confidence_interval` (1e-9). Geometry by numbers; edge cases (bad by, 5 levels, one per level, ties, hostile text, overrides, 1.7e308); 200,000 values.
- code-security-reviewer, one round: PASS. Polish applied: a hidden key keeps no room. Polish not applied: a 200-character level name makes the key wider than the figure (dots `by` has the same; truncation needs a rule for all keys).
- The browser check found the key over the top y label in the new graph; fixed (key starts over the plot, as dots `by`) with a test.
- Not checked: R; the Chromium check by eye only for colour contrast.

## Open points for the owner (how a graph looks), in one place
1. Interval drawn behind the points: it is a light band whatever shape is chosen (task 2).
2. Box: the whisker stems lie under the points (0 to 12% visible); caps and box show. Draw the whiskers over the points?
3. Holder: the large holder means lie under their own points (one is 49% visible). SuperPlots (Lord 2020) draw the means on top.
4. Paired (and crossover): the side-mean ticks lie under the points (34 to 37% visible); the bold mean line shows.
Items 2 to 4 are listed as known in `browser-f3.test.mjs` (KNOWN); changing them changes task 1 and 2 golden files.

## Left, in order
1. Holder row 4b (female and male means per holder as two small linked marks); paired with the differences beside (`second`, a second panel in one figure; row 2b asks for it with crossover).
2. bar-dots, bar, histogram, ecdf, scatter, bland-altman, dose, survival, share-bar, share-stack, pie, time, combo, effects, qq, resid-hist, resid-fit.
3. Legend wording "bracket: 95% CI" and placement (TF-E-8, F4); a key-width rule for long level names.

# Part 4 (18 November 2026, branch `claude/tally-figures-f4`): options the trial's figures screen needs
Tests: `tests/figures/graphs-f4.test.mjs` (11 tests; not yet in the `npm test` line of `package.json`, which is outside this block's folders: add it there). Sheet: `node tests/figures/make-sheet-f4.mjs` -> `golden/sheet-f4.png`. No golden SVG changed.

## Options added (defaults unchanged: a record without them draws byte for byte as before)
- `style.ticks.y.from`, `.to`, `.step` (already in the record, now never dropped silently): start not below end, a dropped end, a step giving under 1 or over 200 ticks -> `axis-range` / `bad-step`; on a log axis a step -> `bad-step`, an end not above zero -> `axis-range`.
- `style.ticks.y.cut`: `false` refuses ends that hide a value or an interval end (`axis-hides-data`); `true` allows them: what lies beyond is clipped at the cut end of the plot, the axis gets the standard break mark (two slanted strokes, element `axis-cut`; the specification names a break mark, TF-E-3, TF-I-5, but not its drawing), warning `axis-cut { low, high }` (counts of values and interval ends cut). An average beyond the ends is refused even with `true` (`axis-hides-summary`). Absent or `null`: pre-F4 behaviour (drawn, warned `outside-axis`). The trial should always send `true` or `false`.
- `style.interval.band` (with `shape`, `place`): behind, `null` or `true` = the light band (as before), `false` = the chosen shape (or the plain line when shape is null) drawn behind, centred, at 0.45 opacity. `true` with over or beside -> `band-needs-behind`; not a boolean -> `option-not-allowed`.
- holder now honours `style.interval.place`: beside (default), over (centred, on top, small points see-through with whole outlines), behind (centred, lighter, under the holders; band unless `band: false`).
- Show or hide in pairs and differences: already supported by `overrides[el].hidden` (els `points`, `summary`, `interval`, `lines`, `zero`, `legend`); now tested in paired, paired `by`, diff and paired diff. A pairs graph has no per-side interval: hiding it is a no-op, asking for one is refused.

## How the trial should call them
`fig.style.ticks.y = Object.assign(fig.style.ticks.y, { from, to, step, cut: false })`; on `axis-hides-data` offer "cut the axis" and resend with `cut: true`. `fig.style.interval = { shape, place, band }` with `band: false` for "bar behind" (stop sending `shape: null` for behind). Pass the hidden overrides to paired and diff as to dots.

## Not done
Square corner for a cut axis (TF-S-5 table: styles not built); unpaired diff ignores `place` (it has no points); clip and break mark not in the Chromium overlap check; no reviewer run.

# Export approach (19 November 2026, branch `claude/tally-figures-export`)
One entry point, `TallyFigures.export(input, { format, dpi, widthMm, colour })`, gives a Promise of a Blob. The figures module draws one closed SVG dialect (measured over the 23 goldens: `svg, title, desc, g, rect, circle, path, text, tspan, defs, clipPath`; paths use M L H V Z; the only transform is `rotate` on text; colours are 6-digit hex or `none`). Units are already points, so SVG coordinates map to PDF with one flip of the y axis. The page runs under a hash-only CSP (`default-src 'none'`, no eval, no WebAssembly, no network) and is one inlined file.

| | Write it ourselves | Library |
|---|---|---|
| PDF | About 350 lines in `export.js`: a translator for exactly the dialect above (it stops with a message at anything else, never guesses), PDF 1.7 objects, cross-reference table, Flate streams through the browser's `CompressionStream`. Text stays text: Type0 font, CIDFontType2, Identity-H, widths from `hmtx`, glyph ids from the font's `cmap` (format 4 and 12), a ToUnicode CMap so copy and search give the right letters. | jsPDF 2.x + svg2pdf.js (both MIT), about 450 KB minified; or pdf-lib + @pdf-lib/fontkit (MIT), about 1 MB, with no SVG reader (we would still write the translator); or PDFKit (MIT), over 2 MB once bundled for a browser. Each handles general SVG and PDF we do not emit. Their bundles carry polyfill code that calls `Function(...)`, which a no-eval CSP blocks or needs auditing at every update; jsPDF also loads optional parts at run time. |
| Font in the PDF | The four Liberation Sans 2.1.5 files (OFL-1.1, about 410 KB each) are embedded whole and unmodified as `FontFile2`, only the faces a figure uses (usually regular and bold). Whole files keep the OFL Reserved Font Name question out of it (a subset is arguably a modified version) and need no subsetter. Cost: about 250 KB per face after Flate. | Libraries subset by default (smaller files, 10 to 30 KB), which renames nothing and so sits in the grey area above; turning it off gives the same size as ours. |
| Word | About 120 lines: a ZIP writer (stored entries, CRC-32 we already have for PNG) and five fixed XML parts. The picture is one inline `wp:inline` drawing at its real size (`wp:extent` in EMU, 36,000 per mm). It carries the SVG (`asvg:svgBlip`, shown by Word 2019 and Microsoft 365, and LibreOffice from about 24.2) with a 600 dpi PNG as the `a:blip` fallback for everything older and Google Docs. The section sets its page size and margins so that 183 mm fits. | `docx` (MIT), about 700 KB with JSZip (JSZip is MIT or GPL-3.0: used under MIT); it can write an SVG picture with a raster fallback, so it would do the job, at that size. `fflate` (MIT, about 30 KB) would only replace the ZIP writer. |
| Risk | Our code is the only reader of our own SVG, so a new element in the figures module must be added here; a test draws every graph kind and fails on any element the translator refuses. Checked from outside by Poppler (`pdfinfo`, `pdffonts`, `pdftotext`), pypdf, python-docx and LibreOffice. | Upstream bugs and updates, a licence line per package, 0.5 to 2 MB more in a one-file page, CSP audit on each update. |

**Proposed: write both ourselves, no new library.** The input is a small closed dialect we control, the formats needed are a narrow, stable part of PDF 1.7 and OOXML, the CSP stays untouched, and independent readers check every file in the tests. The one new asset is the Liberation Sans 2.1.5 font (four files, OFL-1.1, unmodified), recorded in `THIRD_PARTY_LICENSES.md` with its full licence text beside the files.

Details that follow from this:
- PNG: the SVG is drawn on a canvas at `mm / 25.4 * dpi` pixels and gets a `pHYs` chunk. The SVG handed to the canvas carries the font as a `data:` `@font-face`, so the PNG does not depend on installed fonts. The downloaded SVG does not carry the font (it names Liberation Sans, then Arial, which has the same widths) and states its size in mm.
- Text outside the font (no glyph in `cmap`): the PDF export stops with a plain message naming the character, instead of drawing an empty box.
- Greyscale: every colour is replaced by its grey of equal relative luminance (Rec. 709 on linear light, back to sRGB) in the SVG before any format is written, so all six formats agree; in the PDF, greys are written with the `g` and `G` operators (DeviceGray).
- See-through marks use PDF `ExtGState` (`ca`, `CA`); a `g` with `opacity` becomes a transparency group (a Form XObject painted once), which is exact where marks overlap.
- The exported SVG, and the copy drawn for PNG and Word, switch kerning and ligatures off, so text sits where the module measured it (advance widths only) in every format. Text with combining marks or in a right-to-left or complex script is refused in PDF with a plain message (it would need shaping).
- Line joins use SVG's miter limit (4). The PDF `/ID` comes from a hash of the content and the ZIP times are fixed.
- PDF metadata: title from the figure name, no dates, so the same figure gives the same bytes.

**Review (two independent reviewers, one round): both AGREE** with writing both ourselves. Their corrections are in the text above. Still to do by hand: open one .docx in Microsoft Word (python-docx and LibreOffice are lenient readers), and check the PNG in Safari (a known race with fonts inside an SVG picture).

## Export: what is built and checked (19 November 2026)
- `export.js`: `F.export(input, { format, dpi, widthMm, colour })` for one figure (`{ description, data }`) or an A4 page (`{ layout, items }`). The Blob carries `notes` (plain sentences) and `mm`; a refusal rejects with an Error whose `plain` is true. Sentences: `F.export.WORDS`.
- Decisions: a journal width changes the width only, the height stays as drawn; a width is refused when two labels on one line would touch or a label would leave the picture (measured on the redrawn SVG), or when any text is under 6 pt; a page has no journal width (it is A4); two groups "look the same" in grey when their greys are under 15 L* apart and their point shapes match; the Word page is A4 with 12.7 mm margins and grows only for a picture larger than that (a whole A4 page).
- Fixed on the way: the page and the compact grid wrote `font-family="'[object Object]'..."` on their root (the preset's font is an object); they now write the family name.
- Tests: `docs/design/figure-editor-trial/export.test.mjs` (14): Poppler, pypdf, python-docx, Pillow, LibreOffice, Chromium; every example table in every graph type as PDF; PDF drawn by Poppler against SVG drawn by Chromium (under 3% of ink apart).
- Not done: EPS and TIFF (journal-figure-rules.md asks for them later); the PDF embeds whole font files (about 220 KB a face; subsetting would cut this to about 20 KB); a hand check in Microsoft Word and in Safari; the font notice in About (the try-out page has no About; the licence text is inside the page).

# Equation approach (19 November 2026, branch `claude/tally-figures-equation`)
Aim: the formula of a computed column, drawn as a figure (`TallyFigures.equation(desc, style)` gives `{ svg, w, h, latex, text }`), placed on a page and downloaded like any graph. Input is a small tree (`{ name, expr, units }`) or a typed line such as `ratio = (A - B) / sqrt(n)`, read by our own recursive-descent reader (no `eval`, no `Function`). Constraints already fixed: one inlined page under a hash-only CSP (`default-src 'none'`, no eval, no WebAssembly, no network); `export.js` reads one closed SVG dialect (`svg, g, rect, line, circle, path, text, tspan`; the only transform is `rotate` on text; no `use`, no nested `svg`, no `foreignObject`) and embeds only Liberation Sans (regular, bold, italic, bold italic) so that text in a PDF stays real text.

| | Our own layout | KaTeX 0.16 (MIT, fonts OFL-1.1) | MathJax 3 (Apache-2.0) |
|---|---|---|---|
| Output | SVG in the dialect above: one `<text>` per symbol run, `<path>` for fraction bars, the root sign and tall brackets | HTML with CSS, or MathML. No SVG. In a figure it would need `foreignObject`, which taints the canvas (no PNG) and which the PDF and Word writers cannot read | SVG, every glyph as an outline (`path`, `use`, nested `svg`, `matrix` and `scale` transforms) |
| Size added to the page | about 450 lines (about 25 KB) | about 270 KB script, 23 KB CSS, 20 font files (about 300 KB as woff2) | about 2 MB (`tex-svg`), fonts as outline data inside |
| CSP | nothing new | no eval; needs its stylesheet and fonts inlined and hashed | no eval in the core, but it writes style elements at run time, which a hash-only `style-src` blocks; to be audited at every update |
| PDF, Word, PNG through `export.js` | unchanged: the same fonts, so the text is real text (search and copy work), and the existing check "no text under 6 pt" applies | not possible without a second renderer | `export.js` would need `use`, nested `svg` and general transforms; text becomes outlines (no search, no copy, the 6 pt check sees nothing) |
| Typeface | Liberation Sans, the same as every axis label: variables in italic, numbers, functions and units upright (ISO 80000-2) | KaTeX fonts (Computer Modern style), unlike the rest of the figure | the same mismatch |
| Print quality | Vector at any size. Spacing follows TeX's rules in a reduced form (thin space around + and −, thick around =, scripts at 70%, fraction bar on the maths axis, the root sign and tall brackets drawn to fit). A sans maths font has no optical sizes and no stretched glyphs, so it will not match TeX in every detail | TeX quality on screen | TeX quality, as outlines |
| Coverage | Only what the tree has: numbers, columns, + − × ÷, power, root, log, ln, exp, mean, sum, abs, named functions, sub- and superscripts, Greek, units. No matrices, integrals or aligned lines | most of LaTeX maths | most of LaTeX maths |
| Risk | our own layout errors; tests measure every box (no overlap, baseline, sizes) and draw each case in Chromium | upstream updates, 21 licence lines | upstream updates, a larger audit |

**Proposed: our own layout, no new library and no new font.** The tree is small and closed, the result must pass through `export.js` as real text in the font the figures already use, and the page stays one small file under the same CSP. The cost is typography one step below TeX and a short list of supported forms, both acceptable for the formula of one column.

File formats that leave the page:
- **LaTeX** is written from the checked tree by a serialiser, never from typed text, with a fixed list of commands (`\frac`, `\sqrt`, `\sqrt[n]`, `\ln`, `\log_{b}`, `\exp`, `\overline`, `\sum`, `\left( \right)`, `\times`, `\mathrm`, `\operatorname`, `\text`, Greek names). It needs `amsmath` (for `\text` and `\operatorname`). A one-letter name is a variable; a longer name is set with `\text{...}`, escaped in one pass (`\ { } $ & # % _ ^ ~ < > | "` each have one fixed replacement; Greek letters, µ, ° become maths commands), so nothing typed can open a command. Scripts are always braced (`{a}^{{b}^{c}}`). Other non-ASCII letters (é) are left as they are and need a UTF-8 LaTeX (the default since 2018). The tests check every command against the list and the braces; they also parse every output with KaTeX in strict mode when KaTeX is installed (a test tool, never shipped), which proves "parses", not "compiles": no TeX program is installed offline.
- **Plain text** is one line the reader accepts again and that gives the same tree (round trip tested, including `a-(b-c)`, `a/(b*c)`, `a^b^c`, `-x^2`, `(-x)^2`, `2^-3`): `name (units) = expression`, ASCII operators `+ - * / ^`, functions by name, brackets only where the grammar needs them. A column name that is not a plain word, or is the name of a function, is written in square brackets (`[Body mass]`, `[ln]`); units sit in round brackets after the name and never in square brackets.
- **Picture** is the PNG from `export.js`, as for a graph.
- Limits, the same for typed text and for a tree handed in: 500 characters, brackets 40 deep, 200 parts, names of 60 characters; control, bidi and combining characters, `[` and `]` are refused in names; a character the font lacks is refused by name. Numbers keep their digits as typed (`0.10`); `1e-3` is drawn as 1 × 10⁻³. Anything else gives one plain sentence, never an exception. All text reaches the SVG through the module's `esc`.
- Text sizes: two script sizes (70% and 50%), each held at 6 pt or more, so a formula never fails the 6 pt check.
- The tree stores no values and nothing is worked out here: a later computed-column feature brings its own evaluator over the same tree.

**Review (two independent reviewers, one round): both AGREE** with our own layout. Their corrections are in the text above: units no longer share square brackets with names; the tree is checked like typed text; `\text` with one-pass escaping and `amsmath` stated; scripts stop at two sizes; control and bidi characters refused; KaTeX claims reworded (no SVG; an SVG used as a picture cannot load its fonts; inline styles are blocked by a hash-only policy); MathJax is refused for size, outlines and the SVG dialect, not for its licence.

## Equation tree (the input format, for a computed-column feature)
`TallyFigures.equation(desc, style)`; `desc` is a typed line or `{ name, units, expr }`; `style` is `{ size (pt), colour (#rrggbb) }`. Result: `{ ok, svg, w, h (mm), latex, text, baseline, boxes, tree }` or `{ ok: false, reason, message }`. `TallyFigures.equation.read(line)` gives the checked tree alone.

| Node | Fields | Typed as | Drawn as |
|---|---|---|---|
| `num` | `v`: digits as text (`"0.10"`), or a number | `2`, `0.5`, `1e-3` | upright digits; `1e-3` becomes 1 × 10⁻³ |
| `col` | `name`: a column or a symbol | `n`, `x_i`, `sigma`, `[Body mass]` | one letter italic; a word upright; `a_b` gives a subscript; Greek names (`alpha` to `omega`, `Delta`, `Sigma` and so on) become the letter |
| `op` | `op`: `+ - * /`, `a`, `b` | `a + b`, `a * b`, `a / b` (also × · ÷ −) | `/` is a fraction (one line inside a script); `*` is × or, for 2x and kt, nothing |
| `neg` | `a` | `-a` | a minus sign |
| `pow` | `a` base, `b` exponent | `a^b` (right to left: `a^b^c`) | a superscript |
| `root` | `a`, optional `n` | `sqrt(a)`, `cbrt(a)`, `root(a, n)` | a root sign drawn to fit, with its index |
| `fn` | `name`, `args` (a list) | `ln(x)`, `log(x)`, `log(x, 10)`, `log10(x)`, `exp(x)`, `mean(x)`, `sum(x)`, `abs(x)`, `sd sem var median count min max sin cos tan round floor ceil` | `mean` is a bar over its value, `sum` a Σ, `abs` two bars, `exp` is e to a power; the rest an upright name with brackets |

- `name` (optional) is the left side; `units` (optional, needs a name) is shown in brackets after it and may hold letters, digits, space, `/ . · * ^ - % ° µ Ω` (`m^-2` gives a superscript).
- Precedence in typed text, lowest first: `+ -`; `* /` (left to right); unary minus; `^` (right to left, so `-x^2` is −(x²)). `2x` and `2(a + b)` mean multiplication.
- On a page: an item `{ equation: desc, cell }` in `TallyFigures.panel`, drawn at the page's text size. Download: `TallyFigures.export({ equation: desc, style }, { format })`; a journal width does not apply (the figure has the size of its text).
- An unknown function, node type or operator is refused with a sentence, so a new function is added in one place (`FUNCS` in `equation.js`).

## Equation: what is built and checked (19 November 2026)
- `equation.js` (about 400 lines, no library, no new font): reader, tree check, layout, SVG, LaTeX, plain text. Hooks: one branch each in `panel.js` and `export.js`.
- Try-out page: "Equation" under "Other graph types", a box for the formula (the picture follows each key; a formula that cannot be read shows one sentence and the last good picture stays), and Copy LaTeX and Copy plain text beside Copy picture in the Download menu. Fixed on the way: the "Downloaded" line could be hidden early by the timer of an earlier line with the same words.
- Tests: `equation.test.mjs` (18): reader (good, bad, no eval path), tree input, round trip, LaTeX (expected strings, command list, injection), layout (size, 6 pt, baseline, no overlap), PDF read by Poppler (text is text, both faces embedded), a page with graphs, PNG and drawn text widths in Chromium (within 1% of the widths used). Walk: section O, shots 44 to 50.
- Not done: KaTeX was not installed here, so its parse test is skipped (run `npm i -g katex` once to switch it on); no LaTeX compile; limits on a sum (i = 1 to n), matrices, integrals, several lines; "Resize the graph to fill this space" does nothing for an equation; the Text section's size control is not offered for an equation (it takes the preset size, or the page's); no hand check in Word or Safari.

# Agreed figure style in the built code (22 November 2026, branch `claude/figure-style-builder`)
`F.make` (figure.js) already drew the agreed 19 Nov style (figure-style-compare make.js); the setting-by-setting table is in `tally/docs/jobs/figure-style-builder.md`. Changed: the bracket interval beside the points hugs the rightmost point (mean line starts 0.4 mm to its right, as make.js; graphs-more.js `hug`); panels default to solid points (alpha 1); axis numbers, axis titles and group names 12 pt by default (P values stay 10 pt) and groups 17 mm apart, was 18 (Daniel, 22 Nov: "even bigger", "closer together"; 16 mm or less stacks neighbouring P brackets on two levels); the compact grid defaults to 8 pt text and 1.4 mm points at alpha 0.8 (Daniel, 22 Nov: readable and visible when printed small). Golden changed: `graph-dots-beside-bracket.svg`.
