# Oscail icon grammar (v1, 2026-10-24)

Every Oscail icon is drawn to these rules, so no screen mixes styles. The 152 icons of v1 are original drawings; a later icon may start from an open set under an allowed licence when it is redrawn to this grammar and credited (`AGENTS.md`, rule 4). Designers work from the words in `inventory.md` and from this grammar only.

## 1. Canvas
- `viewBox="0 0 24 24"`, always. Shown at 20 px (standard) and 16 or 17 px (small); 32 px for previews only.
- Live area: 2.5 to 21.5 on both axes. Geometry (the centre line of every stroke) stays inside it; the stroke's half-width may spill into the 2.5 unit padding, never beyond it.
- Keylines (the usual footprint, so icons look the same size side by side):
  - circle: centre 12,12, r 8.5 (3.5 to 20.5)
  - square: 4 to 20
  - portrait page: x 5.5 to 18.5, y 3 to 21
  - landscape box: x 3 to 21, y 5.5 to 18.5
  - long lines and axes may use the full live area.
- Optical centre: icons balance on 12,12. A heavy top (folder tab, lid) may sit 0.5 lower.

## 2. Stroke
- One drawing weight, set by CSS from a token, never in the markup:
  - `--icon-stroke: 1.6` (20 px and up: 1.33 px on screen)
  - `--icon-stroke-s: 1.85` (16 and 17 px: 1.23 px on screen, so small icons do not look thinner)
- Caps and joins: round (set by CSS: `stroke-linecap: round; stroke-linejoin: round`).
- The second weight is the **Oscail dot** (section 6). Nothing else changes weight.
- Suggested CSS:
  ```css
  svg.i { width: 20px; height: 20px; fill: none; stroke: currentColor;
          stroke-width: var(--icon-stroke, 1.6); stroke-linecap: round; stroke-linejoin: round; }
  .small svg.i, svg.i.s { width: 17px; height: 17px; stroke-width: var(--icon-stroke-s, 1.85); }
  svg.i.on > :first-child { fill: currentColor; fill-opacity: .22; }
  ```

## 3. Corners: the leaf rule (signature 1)
- Every rectangular container (page, box, folder, window, bubble, card, tile, bar) is a **leaf**: the top-left and bottom-right corners are rounded, the top-right and bottom-left corners are square.
- Leaf radius: 3 for shapes 12 units or wider; 1.5 for small parts (bars, tiles, keys under 6 wide). Never 2.
- Square corners are drawn sharp; the round join softens them by itself.
- Slanted shapes (an open folder's flap, a parallelogram) keep all corners square.
- A speech bubble's tail grows from its square bottom-left corner.
- `rect` with `rx` is allowed only for a fully rounded part (a pill, a knob, a key cap) where the leaf rule does not apply; leaves are drawn as `path` with `a` arcs.

## 4. Pointers open at 120 degrees (signature 2)
- Chevrons, arrowheads and carets are flat: each leg rises 3 for every 5 across (about 31 degrees from the base line, so the point opens at about 120 degrees).
- Sizes (half-width x depth): small head 2.5 x 1.5; arrow head 4 x 2.5; chevron 5 x 3.
- Arrow shafts run to the tip of the head; heads are open (two legs), never closed triangles.
- Curved arrows (undo, redo, rotate) are circular arcs with the same flat head at the end, set on the arc's tangent.

## 5. Breathing joints (signature 3)
- Where two separate objects meet (lens and handle, lid and bin, shackle and lock body, knob and track, strand and cut line), leave a clear gap of about 1 unit (0.9 or more) between the stroke edges. With width 1.6 that means a line's end point sits at least 2.5 units from the centre line of the stroke it approaches.
- Parts of one object (a page and its lines, a bar and its axis tick) may touch.
- Minimum clear space between any two parallel strokes: 1 unit (centre lines 2.5 apart or more).

## 6. The Oscail dot (signature 4)
- A solid dot is `circle r="0.5"`. With either stroke token it renders solid (about 2 px across).
- Use it for points that matter: an origin, a start, a data point, the dot of i and !, the sun in a picture, "more".
- At most three dots per icon, except chart-scatter and more.

## 7. Angles and curves
- Lines run at 0, 45 or 90 degrees, or at the 3:5 pointer slope. Other angles only where the object needs them (a funnel, a dial) and then on the 0.5 grid.
- Circles and round parts: `circle`, `ellipse` or `a` arcs, with x-axis rotation always 0.
- Organic curves (DNA, peaks, waves, signatures): cubic `C`/`c` and `S`/`s`, tangent-continuous at joins. `Q` and `T` are allowed but rarely needed.
- No curve with a radius under 1.5 except the dot.

## 8. Optical size rules
- Draw for 20 px; check at 16 px. If a detail vanishes at 16 px, remove it rather than make a separate small drawing.
- At most 7 elements per icon and at most 4 parallel lines.
- No stroke (sub-path) shorter than 1.5 units except the dot; a short piece that continues a longer stroke is fine.
- Interior spaces (inside a lens, a ring, a wheel) at least 2.5 units across.

## 9. Fills and states
- No fills in the markup. The CSS sets `fill: none`.
- "Filled" or "on" state: the button shows it (tinted background), or the icon gets class `on` and its **first element** is tinted at 22 % by CSS. So any icon with an on state (bookmark, pin, eye, star, lock) puts its closed body first.
- No separate "-filled" drawings.

## 10. Metaphors
- One idea per icon. If it needs two ideas, the second is a small badge (plus, check, dot) at the bottom right, inside the square 15 to 21.5.
- Science icons come from objects on a lab bench or from the science itself (a strand, a gel, a flask, a funnel, a balance, a peak), never from how another app draws it.
- Office icons use plain, public conventions (folder, page, envelope, lens) drawn to this grammar. No brand marks, no letters from a logo, no copied pictograms.
- Letters (bold, italic, heading, sigma) are drawn as strokes to this grammar, not typed in a font.
- Related icons share parts exactly: the same page, lens, tray, strand pair, axes. Shared parts are listed in `inventory.md`.

## 11. Naming
- kebab-case, lower case ASCII, starting with a letter: `chart-bar`, `save-copy`, `map-circular`.
- Name the action or the object, not the look (`delete`, not `bin`).
- Ids never change once shipped; a new drawing keeps the old name.

## 12. Markup rule
- Each icon is the inner SVG markup only: no `<svg>` wrapper, no `<g>`.
- Allowed elements: `path`, `rect`, `circle`, `line`, `polyline`, `ellipse`.
- Allowed attributes, and nothing else:
  `path d` | `rect x y width height rx ry` | `circle cx cy r` | `ellipse cx cy rx ry` | `line x1 y1 x2 y2` | `polyline points`
- No `style`, `class`, `id`, `fill`, `stroke*`, `opacity`, `transform`, no text, no comments.
- Every coordinate, radius and size is a multiple of 0.5. Relative path commands are fine (they resolve to the grid).
- Self-closing tags: `<path d="..."/>`.
- Files: JSON objects `{"name": "<markup>"}`. `check.mjs` must pass with no errors before an icon is handed in.

## 13. Hand-in checklist
1. `node check.mjs batch-x.json` reports no errors.
2. `node check.mjs batch-x.json --against keystones.json --against <old Gloss icons>` reports nothing near-identical to an old icon.
3. Look at it in `preview.html` at 16 px on light and dark, and in both toolbars.
