# Tally species drawings, style v2 (2 November 2026)

Designed for Tally. Original drawings, MIT, Copyright (c) 2026 Daniel Brady. Source of truth: `species.js` (no build step). Look at `preview.html`. Replaces the v1 draft in `tally/docs/design/species-art-2026-11-02/` (kept for the record).

Daniel's brief (2026-11-02): v1's bold contour cluttered the diagram; keep the colours; sleek, professional, minimal, clearly recognisable; specific organisms (no mushroom for yeast); animals must read inside cages in the study designer; no dozens of figures per animal.

## Decision: parametric 2D, not 3D

| | One 3D mouse (three.js + mesh) | Parametric 2D (chosen) |
|---|---|---|
| Size | three.js about 600 KB minified, plus a mesh of 50 to 300 KB per species | About 25 KB for all 18 species and every view |
| Dependencies and licence | three.js is MIT; a free mesh must be found or modelled and its licence checked; a WebGL context per figure | None; our own code |
| Effort to add a strain | One line of colours, but texture or material work for patterns (hooded, agouti) | One line of colours (`coat`, `eye`, `pattern`) |
| Look in cages at 12 to 30 px | A shaded 3D mouse turns into a grey blob; needs a flat-shaded top camera anyway | A top-view silhouette drawn for that size: teardrop, ears, tail |
| Print and figure export | Raster screenshot, or a fragile SVG projection; no one-colour print | Native SVG, sharp at any size, one-colour print through CSS roles |
| Accessibility | A canvas needs separate text; motion to manage | `role="img"` and an `aria-label` on every SVG |
| Turning to any angle | Yes | Three fixed views (side, top, front) plus rotation in the plane (`rotate`) |

3D is not token heavy to write, but heavy to ship and to get right per species; it brings little a biologist needs. Three fixed views cover the gallery, the cage and a portrait.

## API
`TallySpecies.draw(id, { view, coat, eye, pattern, belly, hood, strain, size, rotate, label })` returns an SVG string.
- `view`: `side`, `top` or `front` where the species has it; otherwise its natural view. `size`: height in px (omit to fill the container). `rotate`: degrees, for scattering animals in a cage.
- `pattern` (rodents): `solid`, `agouti` (pale belly) or `hooded` (dark head, shoulders and dorsal stripe).
- `strain` picks a line from `TallySpecies.strains`; explicit colours win. `TallySpecies.list` names each species and its views. `TallySpecies.css` holds the theme and print tokens.
- Colours from callers pass only as `#hex`, a CSS colour name or `var(--x, #hex)`; text is escaped.

## Line and fill
- Flat fills, no contour. Each silhouette has one hairline (`--ts-line` at 50 % opacity), about 1 px at any `size`; parts inside a silhouette have no line.
- Thin parts (legs, tails, veins, stripes) are single strokes in a darker tone of the body, 1 to 2.6 units; no tubes.
- At most three tones per organism. No gradients, shadows, text, ids, `<defs>` or external references.
- Exception, Bombyx mori only (silkworm and silk-moth; manager, 22 Nov 2026, after Daniel: "redraw... do a good job"): up to five tones per animal, and texture may be drawn with fine strokes (fur tufts, fold creases, antenna barbs). Fine marks are still dropped below 48 px.
- Below 48 px: no eye glints and no fine marks (leaf midribs, frog claws, bud scars). Anything that does not read at 32 px is removed, not shrunk.

## Canvas
- Side and natural views: `viewBox 0 0 120 96`; side views face right. Top and front views of mouse and rat: `0 0 96 96`, nose up, so they rotate about the centre.
- The placeholder "An animal" shares the mouse side view's footprint and eye (90, 52.5), for the morph.

## Colour
Colours as v1. Only the hairline and the placeholder change with the theme; a black mouse stays black and gets a light hairline in dark mode. In a dark design view the cage floor should be a mid tone, not near-black, or a black mouse vanishes.

## One-colour print
Class `ts-print` on an ancestor: `light` prints as paper, `mid` as a 35 % screen, `dark` as ink, hairlines as ink. Roles come from luminance, so albino, agouti and black coats, hoods, and red versus white fly eyes stay distinct.

## Specific organisms
Bacteria as rods or cocci; yeast as a budding Saccharomyces cell; mould as hyphae with an Aspergillus-type conidiophore; mushroom only for mushrooms; cell culture as adherent cells on a dish.

## Strains (small on purpose)
Mouse C57BL/6, BALB/c, 129, CD-1; rat Wistar, Sprague Dawley, Long-Evans; fly wild type and white (w1118). A new strain is one line in `strains`, never a drawing. Strains that look the same (BALB/c and CD-1; Wistar and Sprague Dawley) are told apart by the label, not the drawing.

## Avoid
Copying any app's, atlas's or icon set's drawing (rule 4); gender, skin tone, hair or clothing on the person; cartoon faces; a second eye style.
