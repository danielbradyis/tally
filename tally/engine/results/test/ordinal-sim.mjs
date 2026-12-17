// Null simulation for ordinal2 with `holder` (results/ordinal.mjs): how often each test rejects at 0.05 when
// nothing differs. Seeded; the table is test/ordinal-sim.json.
//   node test/ordinal-sim.mjs            every scenario, 4,000 data sets each (about an hour on 4 cores; run in parts)
//   node test/ordinal-sim.mjs 0 3        scenarios 0 to 3; a third argument sets the number of data sets (0: the default),
//                                        a fourth 'dry' writes nothing, a fifth is added to the seed (a fresh seed; never written)
// Data: a score of 1 to 5 from a logistic latent value cut at -1.2, -0.3, 0.5, 1.4, plus a holder effect N(0, sd^2)
// (sd 1: intraclass correlation 0.23 on the latent scale; sd 2: 0.55), m subjects a holder drawn evenly from [mLo, mHi].
// Designs: 'nested' (each holder in one cell of A x B, h holders a cell), 'within' (A between holders, h holders a
// level of A; B varies inside each holder, as sex in a cage), 'nested3' (A with three levels, B two; h holders a cell).
// `start`: a covariate with slope 0.5 on the latent scale, in the model. `each`: eachLevel (simple effects always).
// `big`: a quarter of the holders (at random) have 30 subjects. `adj`: a covariate that is one value a holder and a block of
// three levels inside holders, neither with any effect, both in the model (their tests are the `adjusted` column).
// `one`: the first holder of every cell (of every level of A in 'within') has that many subjects; with `oneCell`, of the first cell only.
// `reps` in a scenario: its own number of data sets (rows where few tests are answered). `leverage`: mean, smallest and largest
// leverage of the answered logit tests (interaction; contrast rows).
// `holder: false`: the same data analysed with no holder option (independent rows; sd 0), as the benchmark for the flow.
// Reported per scenario: the share with a P (answered), their number (n) and, of those, the share below 0.05, for
//   interaction   the interaction test;
//   contrast      each contrast row at a level of reporting fixed in advance (unadjusted P, rows pooled): the simple
//                 effects under `each`, else the averaged effect in the data sets that report it (no interaction shown);
//   family        any Holm P below 0.05 among those rows;
//   flow          any Holm P below 0.05 in whatever the default flow reports (simple effects after an interaction
//                 P below 0.05, else the averaged effect). Choosing the level from the data adds to this rate in every
//                 route (compare the `holder: false` rows); it is the convention of twoWay and ordinal2, not the variance rule;
//   probit        the interaction and the contrast rows of the probit sensitivity, same conditioning as `contrast`;
//   adjusted      (with `adj`) the tests of the further terms, pooled;
//   plainSandwich the first contrast on the plain sandwich with t(G - 1) (engine cluster.cov), for comparison.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { load } from '../ordinal.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../../ordinal/ordinal.mjs';

const S = (design, h, more = {}) => ({ design, h, sd: 1, m: [3, 6], start: false, each: false, holder: true, big: false, adj: false, one: 0, ...more });
export const SCENARIOS = [
  ...[3, 5, 8, 20].map(h => S('nested', h)), ...[3, 5, 8, 20].map(h => S('within', h)),
  ...[2, 3, 5, 8, 20].map(h => S('nested', h, { each: true })),
  ...[3, 5, 8].map(h => S('nested3', h)), ...[3, 5, 8].map(h => S('nested', h, { start: true })),
  ...[3, 5, 8].map(h => S('nested', h, { sd: 2, m: [2, 12] })), S('nested', 3, { sd: 0 }), S('within', 3, { each: true }),
  S('within', 5, { each: true }), S('within', 8, { each: true }), S('nested3', 3, { each: true }), S('nested3', 5, { each: true }),
  S('nested', 3, { sd: 2, m: [2, 12], each: true }), S('nested', 5, { sd: 2, m: [2, 12], each: true }),
  S('nested', 5, { sd: 0, holder: false }), S('nested', 20, { sd: 0, holder: false }),
  ...[3, 5, 8, 20].map(h => S('nested', h, { big: true })), ...[3, 5, 8].map(h => S('nested', h, { big: true, each: true })),
  ...[3, 5, 8].map(h => S('within', h, { big: true })), S('nested', 5, { big: true, sd: 2 }), S('nested3', 5, { big: true }),
  ...[3, 5, 8].map(h => S('nested', h, { adj: true })), S('nested', 5, { adj: true, big: true }),
  ...[[3, 15], [3, 30], [5, 30], [5, 45], [5, 60], [8, 60], [8, 120], [20, 60]].map(([h, one]) => S('nested', h, { one, sd: 1.5 })),
  S('nested', 5, { one: 60, sd: 1.5, each: true }), S('nested', 5, { one: 60 }), S('within', 5, { one: 40, sd: 1.5 }), S('within', 5, { one: 40, sd: 1.5, each: true }),
  // Just under the leverage limit (index 60 on; review, 19 November): the answered tests have a leverage of 0.45 to 0.6. The leverage
  // is on the design (the dominant holder's share of its cell), so which data sets are answered depends on the drawn sizes only.
  // The contrast is the averaged effect: simple effects (`each`) are not answered in these designs at any number of
  // holders tried (3 to 20 a cell), the df lowered for unequal holders being under 3; the row with `oneCell` and `each` has one.
  S('nested', 8, { one: 38, sd: 1.5 }), S('nested', 8, { one: 42 }), S('nested', 5, { one: 20, sd: 1.5 }), S('nested', 5, { one: 24, sd: 1.5, reps: 20000 }),
  S('nested', 5, { one: 22 }), S('nested', 8, { one: 36, sd: 2.5 }), S('nested', 3, { one: 10, sd: 1.5 }), S('within', 5, { one: 12, sd: 1.5 }),
  // The dominant holder in the first cell only: the simple effect at the other level of B does not involve it (the 1% share).
  S('nested', 5, { one: 60, sd: 1.5, each: true, oneCell: true }), S('nested', 5, { one: 22, sd: 1.5, oneCell: true }),
  // Two holders a cell (index 70 on; review, 20 November): equal holders have a leverage of 0.5, so the interaction and
  // the averaged effect are answered when their df reach 3.
  S('nested', 2, { m: [20, 30], sd: 1.5 }), S('nested', 2), S('nested', 2, { m: [8, 10], sd: 2 }),
];
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const CUTS = [-1.2, -0.3, 0.5, 1.4];

export async function simulate(sc, index, reps, seedShift = 0) {
  const O = await load(), la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist(), ord = createOrdinal({ la, dist });
  const u = rng(20261119 + 97 * index + seedShift), norm = () => Math.sqrt(-2 * Math.log(u() || 1e-300)) * Math.cos(2 * Math.PI * u());
  const lvA = sc.design === 'nested3' ? ['a0', 'a1', 'a2'] : ['a0', 'a1'], lvB = ['b0', 'b1'];
  const c = { refused: 0, interaction: [0, 0], row: [0, 0, 0], family: [0, 0], flow: [0, 0], plain: [0, 0], pInt: [0, 0], pRow: [0, 0], adj: [0, 0] }, reasons = {}, levs = { interaction: [], contrast: [] };
  for (let r = 0; r < reps; r++) {
    const d = { y: [], A: [], B: [], h: [], x: [], xh: [], blk: [] }; let id = 0;
    for (const a of lvA) for (const b of (sc.design === 'within' ? [null] : lvB)) for (let k = 0; k < sc.h; k++) {
      const first = id < sc.h; id++; const e = sc.sd * norm(), small = sc.m[0] + Math.floor(u() * (sc.m[1] - sc.m[0] + 1)), m = sc.one && k === 0 && (!sc.oneCell || first) ? sc.one : sc.big && u() < 0.25 ? 30 : small, xh = norm();
      for (let i = 0; i < m; i++) {
        const x = norm(), lat = e + (sc.start ? 0.5 * x : 0) - Math.log(1 / u() - 1);
        d.y.push(1 + CUTS.filter(q => lat > q).length); d.A.push(a); d.B.push(b ?? (u() < 0.5 ? 'b0' : 'b1')); d.h.push(id); d.x.push(x); d.xh.push(xh); d.blk.push('k' + Math.floor(u() * 3));
      }
    }
    const res = O.ordinal2(d, { response: 'y', factor: 'A', by: 'B', levels: [1, 2, 3, 4, 5], ...(sc.holder ? { holder: 'h' } : {}), ...(sc.start ? { start: 'x' } : {}), ...(sc.adj ? { covariate: 'xh', block: 'blk' } : {}), ...(sc.each ? { eachLevel: true } : {}) });
    if (!res.ok) { c.refused++; reasons[res.reason] = (reasons[res.reason] || 0) + 1; continue; }
    c.interaction[0] += res.interaction.p != null; c.interaction[1] += res.interaction.p != null && res.interaction.p < 0.05;
    if (res.interaction.p != null && sc.holder) levs.interaction.push(res.interaction.leverage);
    const rows = res.effect.contrasts, shown = rows.filter(q => q.p != null);
    c.flow[0] += shown.length > 0; c.flow[1] += shown.some(q => q.pHolm < 0.05);
    if (res.adjustedFor) for (const a of res.adjustedFor) if (a.p != null && sc.adj) { c.adj[0]++; c.adj[1] += a.p < 0.05; }
    const pb = res.sensitivity.result;
    if (pb) { c.pInt[0] += pb.interaction.p != null; c.pInt[1] += pb.interaction.p != null && pb.interaction.p < 0.05; }
    if (pb && (sc.each || res.effect.report === 'main_effect')) { const ps = pb.contrasts.filter(q => q.p != null); c.pRow[0] += ps.length; c.pRow[1] += ps.filter(q => q.p < 0.05).length; }
    if (sc.each || res.effect.report === 'main_effect') {
      c.row[0] += shown.length; c.row[1] += shown.filter(q => q.p < 0.05).length; c.row[2] += rows.length;
      if (sc.holder) for (const q of shown) levs.contrast.push(q.leverage);
      c.family[0] += shown.length > 0; c.family[1] += shown.some(q => q.pHolm < 0.05);
    }
    // the first contrast row on the plain sandwich, t on G - 1 (2 x 2 designs only: one coefficient or A + A:B / 2)
    if (lvA.length === 2 && sc.holder) {
      const f = ord.fit({ response: 'y', levels: [1, 2, 3, 4, 5], terms: ['A', 'B', 'A:B', ...(sc.start ? ['x'] : []), ...(sc.adj ? ['xh', 'blk'] : [])], factors: { A: lvA, B: lvB }, cluster: 'h' }, d);
      if (f.ok) {
        const i = f.covNames.indexOf('Aa1'), j = f.covNames.indexOf('Aa1:Bb1'), w = res.effect.report === 'main_effect' ? 0.5 : 0, V = f.cluster.cov, J1 = f.thresholds.length;
        const est = f.coefficients[i - J1] + w * f.coefficients[j - J1], se = Math.sqrt(V[i][i] + 2 * w * V[i][j] + w * w * V[j][j]);
        c.plain[0]++; c.plain[1] += dist.tTwoSided(est / se, f.cluster.df) < 0.05;
      }
    }
  }
  const rate = ([n, k]) => (n ? +(k / n).toFixed(4) : null), fitted = reps - c.refused;
  const span = v => (v.length ? { mean: +(v.reduce((t, x) => t + x, 0) / v.length).toFixed(4), min: +Math.min(...v).toFixed(4), max: +Math.max(...v).toFixed(4) } : null);
  return { index, ...sc, reps, refused: c.refused, reasons,
    interaction: { answered: +(c.interaction[0] / reps).toFixed(4), n: c.interaction[0], reject: rate(c.interaction) },
    contrast: { answered: c.row[2] ? +(c.row[0] / c.row[2]).toFixed(4) : null, n: c.row[0], reject: rate(c.row) },
    family: { n: c.family[0], reject: rate(c.family) }, flow: { n: c.flow[0], reject: rate(c.flow) },
    probit: { interaction: rate(c.pInt), interactionN: c.pInt[0], contrast: rate(c.pRow), contrastN: c.pRow[0] }, ...(sc.adj ? { adjusted: { n: c.adj[0], reject: rate(c.adj) } } : {}),
    ...(sc.holder ? { leverage: { interaction: span(levs.interaction), contrast: span(levs.contrast) } } : {}), plainSandwich: { reject: rate(c.plain) } };
}

if (import.meta.url === new URL(process.argv[1], 'file://').href) {
  const from = Number(process.argv[2] ?? 0), to = Number(process.argv[3] ?? SCENARIOS.length - 1), reps = Number(process.argv[4] ?? 0) || 4000, seedShift = Number(process.argv[6] ?? 0), dry = process.argv[5] === 'dry' || seedShift !== 0;
  const out = new URL('./ordinal-sim.json', import.meta.url), all = existsSync(out) ? JSON.parse(readFileSync(out)) : { reps, alpha: 0.05, rows: [] };
  for (let i = from; i <= to; i++) {
    const row = await simulate(SCENARIOS[i], i, process.argv[4] > 0 ? reps : SCENARIOS[i].reps ?? reps, seedShift);
    console.log(JSON.stringify(row));
    if (!dry) { const cur = existsSync(out) ? JSON.parse(readFileSync(out)) : all; cur.rows = [...cur.rows.filter(q => q.index !== i), row].sort((a, b) => a.index - b.index); writeFileSync(out, JSON.stringify(cur, null, 1) + '\n'); }
  }
}
