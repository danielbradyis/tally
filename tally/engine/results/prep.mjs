// Tally engine, results: partially replicated (p-rep) designs for early-generation trials (catalogue row 3.24, the
// layout only; the analysis with spatial models of row 20.5 is not here).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the description only: Cullis, Smith and Coombes (2006) JABES
// 11:381-393 (a fraction p of the test entries in duplicate, the rest once; the duplicates spread over blocks). No code
// from DiGGer, FielDHub or any other package.
//
// p_rep_design(input): { entries (names or a count, 4 to 10000), fraction (of entries in duplicate, 0 < p <= 1, default
//   0.25), replicated (names of entries that must be in duplicate, optional; counted in the fraction), checks (names or a
//   count, 0 to 50, default 0: each check is put once in every block), blocks (2 to 500, default 4), seed (default 1) }.
//   Duplicated entries d = max(1, round(p e)) (or the number named when more). Allocation, seeded: duplicated entries in a
//   random order, each to the two different blocks with the fewest duplicate plots so far, ties broken by the fewest
//   pairs already shared by the two blocks, then at random; then single entries one by one to the block with the fewest
//   plots. Duplicate plots per block and plots per block each differ by at most one; the two copies are never in one
//   block. Orders within blocks shuffled.
// -> plots [{ block, plot, entry, copy (1 or 2; 1 for single entries), check }], duplicated (names), blockSizes,
//    duplicatesPerBlock, blockPairs (how many duplicated entries each pair of blocks shares: min and max).
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { intIn, shuffle } from './doekit.mjs';

export function createPRep({ makeRng }) {
  function namesOrCount(v, lo, max, prefix) {
    if (Number.isInteger(v)) return v >= lo && v <= max ? Array.from({ length: v }, (_, i) => prefix + (i + 1)) : null;
    if (!isList(v) || v.length < lo || v.length > max) return null;
    const a = Array.from(v);
    if (a.some(x => typeof x !== 'string' || x === '' || x.length > 100) || new Set(a).size !== a.length) return null;
    return a;
  }
  function pRep(input) {
    const ID = 'p_rep_design', q0 = plain(input) ? input : {};
    if (q0.entries === undefined) return refuse(ID, 'entries_needed');
    const entries = namesOrCount(q0.entries, 4, 10000, 'entry');
    if (!entries) return refuse(ID, 'bad_entries');
    const checks = q0.checks === undefined ? [] : namesOrCount(q0.checks, 0, 50, 'check');
    if (!checks) return refuse(ID, 'bad_checks');
    if (checks.some(c => entries.includes(c))) return refuse(ID, 'check_and_entry_share_a_name');
    const p = q0.fraction === undefined ? 0.25 : q0.fraction;
    if (!(fin(p) && p > 0 && p <= 1)) return refuse(ID, 'bad_fraction');
    const b = intIn(q0.blocks, 2, 500, 4);
    if (b === null) return refuse(ID, 'bad_blocks');
    const seed = q0.seed === undefined ? 1 : q0.seed;
    if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(ID, 'bad_seed');
    let forced = [];
    if (q0.replicated !== undefined) {
      if (!isList(q0.replicated) || q0.replicated.length > entries.length) return refuse(ID, 'bad_replicated');
      forced = Array.from(q0.replicated);
      const known = new Set(entries);
      if (forced.some(x => typeof x !== 'string' || !known.has(x)) || new Set(forced).size !== forced.length) return refuse(ID, 'bad_replicated');
    }
    const rng = makeRng(seed), e = entries.length, d = Math.max(1, Math.round(p * e), forced.length);
    const fset = new Set(forced), rest = shuffle(entries.filter(x => !fset.has(x)), rng);
    const dup = [...forced, ...rest.slice(0, d - forced.length)], single = rest.slice(d - forced.length);
    const blocks = Array.from({ length: b }, () => []), dupCount = new Array(b).fill(0);
    const pair = Array.from({ length: b }, () => new Array(b).fill(0));
    // work: the pair rule scans at most 60 x 60 block pairs per duplicated entry (60 of the blocks with the fewest
    // duplicates, at random, when there are more), so 1e4 entries cost under 4e7 steps
    for (const x of shuffle(dup.slice(), rng)) {
      let lo = Infinity; for (const c of dupCount) if (c < lo) lo = c;
      let cand = []; for (let i = 0; i < b; i++) if (dupCount[i] === lo) cand.push(i);
      shuffle(cand, rng);
      if (cand.length < 2) { let lo2 = Infinity, more = []; for (let i = 0; i < b; i++) if (dupCount[i] > lo && dupCount[i] < lo2) lo2 = dupCount[i];
        for (let i = 0; i < b; i++) if (dupCount[i] === lo2) more.push(i); cand = cand.concat(shuffle(more, rng)); }
      if (cand.length > 60) cand = cand.slice(0, 60);   // the blocks at the lowest count come first, so some stay
      let bi = -1, bj = -1, best = Infinity;
      const first = cand.filter(i => dupCount[i] === lo);
      for (const i of first) for (const j of cand) { if (j === i) continue; const key = (dupCount[j] - lo) * 1e9 + pair[i][j]; if (key < best) { best = key; bi = i; bj = j; } }
      blocks[bi].push({ entry: x, copy: 1, check: false }); blocks[bj].push({ entry: x, copy: 2, check: false });
      dupCount[bi]++; dupCount[bj]++; pair[bi][bj]++; pair[bj][bi]++;
    }
    for (const x of single) {
      let lo = Infinity, at = []; for (let i = 0; i < b; i++) { const n = blocks[i].length; if (n < lo) { lo = n; at = [i]; } else if (n === lo) at.push(i); }
      blocks[at[rng.below(at.length)]].push({ entry: x, copy: 1, check: false });
    }
    for (const bl of blocks) for (const c of checks) bl.push({ entry: c, copy: 1, check: true });
    const plots = [];
    blocks.forEach((bl, i) => shuffle(bl, rng).forEach((x, j) => plots.push({ block: i + 1, plot: j + 1, ...x })));
    let pmin = Infinity, pmax = 0; for (let i = 0; i < b; i++) for (let j = i + 1; j < b; j++) { if (pair[i][j] < pmin) pmin = pair[i][j]; if (pair[i][j] > pmax) pmax = pair[i][j]; }
    return { ok: true, analysis: ID, entries: e, duplicated: dup, nDuplicated: d, fraction: d / e, checks, blocks: b, seed,
      totalPlots: plots.length, blockSizes: blocks.map(bl => bl.length), duplicatesPerBlock: dupCount, blockPairs: { min: pmin, max: pmax }, plots };
  }
  return { pRep };
}
