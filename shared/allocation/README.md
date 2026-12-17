# Allocation: who goes in which group, where, in what order, under which code

Pure JavaScript (`OscailAllocation`, also `module.exports`), no dependencies. Fills a `shared/layout-grid` state when given one. Same seed, same result.

```js
const A = OscailAllocation;
const r = A.allocate({ method: 'blocked', groups: ['Control', 'Drug'], units: ['U01', 'U02' /* ... */],
                       layout: layoutState /* or places: [{ id, label, capacity }] */, seed: A.newSeed() });
if (!r.ok) /* r.reason, r.vars, r.nearest: say it through your tr() */;
r.allocation;   // { method, groups, ratio, unitLevel, list: [{ id, group, holder?, units?, place?, position? }], blocks, prng, prngVersion, seed, date, constrained, fingerprint }
r.layout;       // a layout-grid state with every unit placed (only when a layout was given)
r.warnings;     // [{ id: 'strata-thin', vars }]
const m = A.measureOrder({ list: r.allocation.list, method: 'balanced', seed });   // { method, seed, list: [{ id, order }] }
const c = A.makeCodes({ list: r.allocation.list, seed });   // { perUnit, groupCodeForPreparations, codes: { unit: 'KT' }, groupCodes? }
A.allocationCsv(r.allocation); A.orderCsv(m); A.codeSheetCsv(c, list) /* no group */; A.keyCsv(c, list) /* a separate file */;
await A.fingerprintOf({ allocation, measureOrder, codes }, hasher?);   // SHA-256 hex; pass the seal's hasher to use the seal's
```

| Method | Needs |
|---|---|
| `simple` | exact group sizes (from `ratio`), shuffled |
| `blocked` | permuted blocks; `blockSize` a multiple of the ratio total (else `block-size`); `varyBlocks` for random sizes (recorded as `blocked_varying`) |
| `stratified` | `{ id, stratum }` units; blocked inside each stratum; warns `strata-thin` under two blocks a stratum; each list item keeps its `stratum` (blind keeps it too) |
| `rcbd` | `{ id, block }` units; each block a whole number of ratio totals (else `block-incomplete`); each list item gets `place` = its block, so tables and `by_block` order treat blocks as places |
| `latin_square` | exactly k x k units; every group once in every row and column |
| `factorial` | `factors: [{ name, levels }]`; every cell is a group; with `name` empty a cell is named by its levels alone (`Leaf, Light 1`) |
| `crossover` | `treatments`; Williams sequences, balanced for period; each item has `periods` |

- A unit with `holder` makes the holder the allocated item (never split); its units are nested in `units`.
- `places` or `layout` (a place per shelf, rack or plate): units are dealt to places, then balanced inside each. A place that cannot hold every group is refused (`groups-exceed-places`, with `nearest`); more units than room is `too-many-units`.
- Seeds come from `crypto.getRandomValues` (`newSeed`); the PRNG is mulberry32, version 1, recorded with the list.
- Codes use letters without I, L, O: two letters, three above 200 units; random, so they never hint at a group.
- CSV cells that start with `=`, `+`, `-` or `@` get a leading apostrophe.

Tests: `node --test shared/allocation/allocation.test.mjs`. Licence: MIT, Copyright (c) 2026 Daniel Brady.

## Plan and Key apart (10 Dec 2026)
`allocate()` returns the full record (groups and seed) for the host to use in memory only. Before anything is stored or shared:
```js
const plan = A.blind(allocation, codes, order, { cells });   // no group, no seed, no group codes: safe to share and seal
const key  = A.makeKey(allocation, codes);                    // private: code to group, the seed, a random 128-bit salt
const fp   = await A.keyFingerprint(key, hasher?);            // goes in the plan as keyFingerprint
A.keyText(key); A.parseKey(text);                             // the file (JSON); parseKey returns null for anything that is not a Key
await A.keyMatches(A.parseKey(text), fp, hasher?);            // true only when every byte of the Key still matches
```
Inside a place, block or stratum only full blocks of `sum(ratio)` are used (a block size above that, or varying, only while it fits); the few left over in each place are pooled and given out as one more permuted block, so group sizes stay within one. With places the method is recorded as what ran (`blocked_within_place`, `stratified_within_place`, `crossover_within_place`, `factorial_within_place`); `rcbd` with places is refused (`rcbd-places`). `measureOrder` also takes `method: 'by_block'` (one place after another).
