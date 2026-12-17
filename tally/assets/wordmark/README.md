# Tally wordmark

Chosen by Daniel on 17 November 2026 (round-8 comparison, version b). Design history: `tally/docs/design/logo-concepts/`.

The word "Tally" in black. The two l's are bars with error bars: the first l carries the larger error bar so the eye is not pulled to the right. The T stays taller than both error bars.

| File | Use |
|---|---|
| `tally-wordmark.svg` | Master, transparent background. Use this wherever SVG is accepted (print, merch, slides) |
| `tally-wordmark-white-bg.svg` | Same on a white box, for previews |
| `png/tally-wordmark-<width>.png` | Transparent PNGs, 256 to 4096 px wide |
| `small-size-check.png` | The wordmark from 16 to 120 px high |
| `generate.py` | Rebuilds the SVG from the font (needs fontTools and the `@fontsource/rubik` package) |

## Specification
- Letters T, a, y: Rubik SemiBold (600), outlined; no font file is needed to use the logo.
- l's: plain bars at Rubik's stem width, corner radius 12% of the bar width, 86% of the cap height.
- Error bars: round-ended stroke 2.4% of cap height; first l 9.5% of cap height, second l 5%; cap 62% of the bar width.
- Colour: black only, on white or a light background. No inverted version.
- Font licence: Rubik, Copyright 2015 The Rubik Project Authors, SIL Open Font Licence 1.1 (credited in `tally/THIRD_PARTY_LICENSES.md`).

This is the wordmark (the written name). The program icon is separate: `shared/branding/logos/tally.svg`, under the rules in `shared/branding/BRAND.md`.

## Colour on screen (Daniel, 18 November 2026)
On Tally's screens the wordmark is the same blue as everything else, `#2f5f8a`: "You can't have a white page, everything blue, and then have one black word in the corner." `tally-wordmark-blue.svg` is the same drawing in that blue (made from `tally-wordmark.svg` by changing the colour only). This replaces "black only" above for screens; black stays for print on its own.
