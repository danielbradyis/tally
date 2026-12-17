// End-to-end reference cross-check: the seeded generator of messy datasheets (job tally-beta-e2e-scipy-crosscheck, 16 Dec 2026).
// Each scenario holds the sheet exactly as a user would type it (cols of text cells, labels, the chosen test, options) and the
// "truth": the clean data the sheet means once missing cells, exclusions and technical replicates are dealt with. Python
// (scipy_ref.py) computes its reference from the truth only; run.mjs checks that Tally read the same truth from the messy cells,
// then compares Tally's numbers with Python's. Same seed, same scenarios, on every machine.
// MIT License, Copyright (c) 2026 Daniel Brady.

/* ---------- a seeded random source (mulberry32) ---------- */
export function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => { let x = 0; while (x === 0) x = u(); return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * u()); };
  const int = (lo, hi) => lo + Math.floor(u() * (hi - lo + 1));
  const pick = arr => arr[Math.floor(u() * arr.length)];
  const shuffle = arr => { const a2 = arr.slice(); for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; } return a2; };
  return { u, normal, int, pick, shuffle };
}

/* ---------- cell text ---------- */
const MISSING = ['NA', 'N/A', 'ND', 'n.d.', '', '  ', 'na', 'NaN'];
const GENE_IDS = ['SEPT9', 'MARCH1', 'OCT4', 'DEC1', 'SEPT2', 'MARCH5', 'APR1', 'NOV2', 'JAN3', 'FEB10'];
/* the text of a number: d decimals, or 10 significant digits (exponent form) when the scale is extreme. truth = what the text means */
function text(v, st) {
  let s = st.sig ? v.toPrecision(10) : v.toFixed(st.dec);
  if (/e/.test(s)) s = s.replace(/\.?0+e/, 'e');
  if (s === '-0' || /^-0\.0*$/.test(s)) s = s.slice(1);
  const truth = Number(s);
  if (st.euro) s = s.replace('.', ',');
  if (st.ws && st.r.u() < 0.3) s = st.r.pick([' ', '  ', '\t']) + s + st.r.pick(['', ' ', '   ']);
  return { s, truth };
}
/* a style for a scenario's numbers: decimals, extreme scales, decimal commas, padding */
function style(r, m) { return { r, dec: m.dec === undefined ? 3 : m.dec, sig: !!m.sig, euro: !!m.euro, ws: !!m.ws }; }
/* the IDs of n units: plain, leading zeros, gene-name lookalikes, or both '1' and '001' (two different units) */
function ids(n, r, m, prefix = 'M') {
  if (m.zeroIds) return Array.from({ length: n }, (_, i) => String(i + 1).padStart(3, '0'));
  if (m.zeroClash) { const h = Math.ceil(n / 2); return Array.from({ length: n }, (_, i) => (i < h ? String(i + 1) : String(i + 1 - h).padStart(3, '0'))); }
  if (m.geneIds) return Array.from({ length: n }, (_, i) => (i < GENE_IDS.length ? GENE_IDS[i] : GENE_IDS[i % GENE_IDS.length] + '-' + i));
  return Array.from({ length: n }, (_, i) => prefix + (i + 1));
}

/* ---------- values ---------- */
/* n values around mean with sd, then the scenario's transform (scale, offset, ties, zero spread) */
function draw(r, n, mean, sd, m) {
  let v = Array.from({ length: n }, () => mean + sd * r.normal());
  if (m.skew) v = v.map(x => mean + sd * (Math.exp(r.normal()) - 1));
  if (m.ties) v = v.map(x => Math.round(x * 2) / 2);
  if (m.intTies) v = v.map(x => Math.round(x));
  if (m.scale) v = v.map(x => x * m.scale);
  if (m.offset) v = v.map(x => x + m.offset);
  return v;
}
/* the transform alone, for values made elsewhere */
const tf = (x, m) => { if (m.ties) x = Math.round(x * 2) / 2; if (m.intTies) x = Math.round(x); if (m.scale) x *= m.scale; if (m.offset) x += m.offset; return x; };

/* missing cells and exclusions: which rows of n become a missing token or are left out by the user */
function holes(r, n, m) {
  const miss = new Set(), excl = new Set();
  const k = m.na ? Math.max(1, Math.round(n * m.na)) : 0, e = m.exclude ? Math.max(1, Math.round(n * m.exclude)) : 0;
  const order = r.shuffle(Array.from({ length: n }, (_, i) => i));
  order.slice(0, k).forEach(i => miss.add(i)); order.slice(k, k + e).forEach(i => excl.add(i));
  return { miss, excl };
}

/* ---------- families: each returns { cols, labels, chosen, options, truth } or null ---------- */
const L_LONG3 = (extra = {}) => ({ cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: Object.assign({ layout: 'long' }, extra) });

/* independent groups, long layout: ID, Group, Y; technical replicates per ID when m.reps (readings 'several' unless m.repsUndeclared) */
function groupsSheet(r, m, spec) {
  const st = style(r, m), id = [], gcol = [], y = [], left = [], truth = spec.map(() => []), unitVals = spec.map(() => new Map());
  let unitNo = 0;
  spec.forEach((g, gi) => {
    const vals = g.values, H = holes(r, vals.length, m);
    const uid = ids(vals.length, r, m, 'M').map(s => (m.zeroIds || m.geneIds || m.zeroClash ? s + (gi ? '-' + gi : '') : 'M' + (++unitNo)));
    vals.forEach((v, i) => {
      const reps = m.reps ? m.reps : 1;
      for (let k = 0; k < reps; k++) {
        const val = reps > 1 ? v + (m.repSd || 0.05) * Math.abs(v || 1) * r.normal() : v;
        const row = y.length; id.push(uid[i]); gcol.push(g.name);
        if (H.miss.has(i)) { y.push(r.pick(MISSING)); continue; }
        const t = text(val, st); y.push(t.s);
        if (H.excl.has(i)) { left.push({ row, col: 2, why: 'excluded', text: 'pipetting error' }); continue; }
        if (!unitVals[gi].has(uid[i])) unitVals[gi].set(uid[i], []);
        unitVals[gi].get(uid[i]).push(t.truth);
      }
    });
    for (const arr of unitVals[gi].values()) truth[gi].push(arr.reduce((a, b) => a + b, 0) / arr.length);   /* one value per biological unit, declared or not */
  });
  const extra = m.reps && !m.repsUndeclared ? { readings: 'several' } : {};
  if (left.length) extra.left = left;
  return { cols: [{ name: 'Mouse', cells: id }, { name: 'Treatment', cells: gcol }, { name: 'Expression (a.u.)', cells: y }], labels: L_LONG3(extra), truth: { groups: truth, names: spec.map(g => g.name) } };
}

/* paired, long layout (ID, Time, Y), each unit read Before and After; incomplete pairs by design */
function pairedSheet(r, m, n, mean, sd, shift, rho = 0.6) {
  const st = style(r, m), uid = ids(n, r, m, 'P'), rows = [], left = [];
  const x = draw(r, n, mean, sd, {}), y = x.map(v => mean + shift + rho * (v - mean) + Math.sqrt(1 - rho * rho) * sd * r.normal());
  const X = x.map(v => tf(v, m)), Y = y.map(v => tf(v, m));
  if (m.zeroDiff) for (let i = 0; i < n; i += 3) Y[i] = X[i];
  const pairs = [];
  const H1 = holes(r, n, m), drop = new Set(), miss2 = new Set(), both = new Set();
  if (m.incomplete) { for (let i = 0; i < n; i++) { const q = r.u(); if (q < 0.08) drop.add(i); else if (q < 0.16) miss2.add(i); else if (q < 0.2) both.add(i); } }
  const order = m.shuffleRows ? r.shuffle([...Array(2 * n).keys()]) : [...Array(2 * n).keys()];
  const tx = X.map(v => text(v, st)), ty = Y.map(v => text(v, st));
  for (const k of order) {
    const i = k % n, second = k >= n, row = rows.length;
    let cell = second ? ty[i].s : tx[i].s;
    if ((!second && (drop.has(i) || both.has(i))) || (second && (miss2.has(i) || both.has(i))) || (second && H1.miss.has(i))) cell = r.pick(MISSING);
    rows.push([uid[i], second ? 'After' : 'Before', cell]);
    if (second && H1.excl.has(i)) left.push({ row, col: 2, why: 'excluded', text: 'bubble in cuvette' });
  }
  for (let i = 0; i < n; i++) if (!drop.has(i) && !both.has(i) && !miss2.has(i) && !H1.miss.has(i) && !H1.excl.has(i)) pairs.push([tx[i].truth, ty[i].truth]);
  const extra = { differs: 'when' }; if (left.length) extra.left = left;
  return { cols: [{ name: 'Animal', cells: rows.map(q => q[0]) }, { name: 'Time', cells: rows.map(q => q[1]) }, { name: 'Glucose (mmol/L)', cells: rows.map(q => q[2]) }], labels: L_LONG3(extra), truth: { pairs } };
}

/* wide: one row per unit, one column per measurement (Bland-Altman, correlation, regression, repeated measures) */
function wideSheet(r, m, names, matrix, roles, sheetExtra = {}) {
  const st = style(r, m), n = matrix.length, uid = ids(n, r, m, 'S'), H = holes(r, n, m), left = [], keep = [];
  const cols = [{ name: 'Subject', cells: uid.slice() }, ...names.map(nm => ({ name: nm, cells: [] }))];
  matrix.forEach((row, i) => {
    const vals = row.map(v => text(v, st));
    const missAt = H.miss.has(i) ? r.int(0, names.length - 1) : -1, exAt = H.excl.has(i) ? r.int(0, names.length - 1) : -1;
    vals.forEach((t, j) => cols[j + 1].cells.push(j === missAt ? r.pick(MISSING) : t.s));
    if (exAt >= 0) left.push({ row: i, col: exAt + 1, why: 'excluded', text: 'reader error' });
    if (missAt < 0 && exAt < 0) keep.push(vals.map(t => t.truth));
  });
  const sheet = Object.assign({}, sheetExtra); if (left.length) sheet.left = left;
  return { cols, labels: { cols: [{ role: 'id' }, ...roles], sheet }, truth: { rows: keep } };
}

/* ---------- scenario recipes per test ---------- */
const MESS = [
  { name: 'clean' }, { name: 'whitespace+NA', ws: true, na: 0.1 }, { name: 'decimal comma', euro: true, dec: 2 }, { name: 'gene-name IDs', geneIds: true, na: 0.05 },
  { name: 'leading-zero IDs', zeroIds: true }, { name: 'IDs 1 and 001', zeroClash: true }, { name: 'manual exclusions', exclude: 0.12 },
  { name: 'exclusions+NA+comma', exclude: 0.1, na: 0.1, euro: true, dec: 2, ws: true }, { name: 'tiny scale 1e-8', scale: 1e-8, sig: true },
  { name: 'huge scale 1e8', scale: 1e8, sig: true }, { name: 'offset 1e6', offset: 1e6, dec: 4 }, { name: 'ties (halves)', ties: true, dec: 1 },
  { name: 'integer ties', intTies: true, dec: 0 }, { name: 'negative values', offset: -20 }, { name: 'skewed', skew: true },
  { name: 'offset 1e9 with spread 1e-3', scale: 1e-3, offset: 1e9, dec: 6 },
];
const pickMess = (r, list) => r.pick(list);

function twoGroup(id, seed) {
  const r = rng(seed), out = [];
  const variants = [...MESS, { name: 'n=500 per group', big: true }, { name: 'n=500 per group, no ties', big: true, dec: 7 }, { name: 'unbalanced 4 vs 25', unbal: true }, { name: 'zero variance arm', zerovar: true },
    { name: 'n=2 arm', tiny: 2 }, { name: 'n=1 arm', tiny: 1 }, { name: 'all-zero arm', allzero: true }, { name: 'triplicate wells declared', reps: 3 },
    { name: 'triplicate wells undeclared', reps: 3, repsUndeclared: true }];
  return variants.map((m, vi) => {
    const n1 = m.big ? 500 : m.unbal ? 4 : m.tiny ? m.tiny : r.int(6, 14), n2 = m.big ? 500 : m.unbal ? 25 : r.int(6, 14);
    let a = draw(r, n1, 10, 2, m), b = draw(r, n2, 11.5, m.unbal ? 4 : 2.5, m);
    if (m.zerovar) a = a.map(() => tf(10, m)); if (m.allzero) a = a.map(() => 0);
    const s = groupsSheet(r, m, [{ name: 'Vehicle', values: a }, { name: 'Drug', values: b }]);
    return { family: 'two-group', id, variant: m.name, seed: seed * 100 + vi, ...s, chosen: { id, factors: 'one' }, options: { order: ['Vehicle', 'Drug'], measure: 'Expression (a.u.)' }, mess: m };
  });
}
function kGroup(id, seed) {
  const r = rng(seed);
  const variants = [...MESS, { name: 'n=500 total', big: true }, { name: 'unbalanced 3/9/20, unequal sd', unbal: true }, { name: 'zero variance arm', zerovar: true }, { name: 'n=2 arm', tiny: 2 },
    { name: 'five groups', five: true }, { name: 'triplicate wells declared', reps: 3 }];
  return variants.map((m, vi) => {
    const k = m.five ? 5 : 3, names = ['Control', 'Low', 'High', 'Max', 'Extra'].slice(0, k);
    const ns = names.map((_, i) => (m.big ? 167 : m.unbal ? [3, 9, 20][i] : m.tiny && i === 0 ? 2 : r.int(5, 12)));
    const spec = names.map((nm, i) => ({ name: nm, values: m.zerovar && i === 1 ? Array(ns[i]).fill(tf(12, m)) : draw(r, ns[i], 10 + 1.2 * i, m.unbal ? 1 + 2 * i : 2, m) }));
    const s = groupsSheet(r, m, spec);
    return { family: 'k-group', id, variant: m.name, seed: seed * 100 + vi, ...s, chosen: { id, factors: 'one' }, options: { order: names, measure: 'Expression (a.u.)' }, mess: m };
  });
}
function paired(id, seed) {
  const r = rng(seed);
  const variants = [...MESS.filter(m => !m.zeroClash), { name: 'incomplete pairs', incomplete: true }, { name: 'incomplete pairs + shuffled rows', incomplete: true, shuffleRows: true },
    { name: 'zero differences', zeroDiff: true, dec: 2 }, { name: 'n=500', big: true }, { name: 'n=3', tiny: 3 }];
  return variants.map((m, vi) => {
    const n = m.big ? 500 : m.tiny || r.int(8, 20);
    if (id === 'blandaltman') {
      const truthX = draw(r, n, 6, 1.5, {}), M = truthX.map(x => [tf(x, m), tf(x + 0.3 + 0.25 * r.normal(), m)]);
      if (m.zeroDiff) for (let i = 0; i < n; i += 3) M[i][1] = M[i][0];
      const s = wideSheet(r, m, ['Glucose, lab (mmol/L)', 'Glucose, meter (mmol/L)'], M, [{ role: 'measure' }, { role: 'measure' }], { layout: 'long', differs: 'what' });
      return { family: 'paired', id, variant: m.name, seed: seed * 100 + vi, cols: s.cols, labels: s.labels, truth: { pairs: s.truth.rows }, chosen: { id }, options: {}, mess: m };
    }
    const s = pairedSheet(r, m, n, 6, 1.5, 0.5);
    return { family: 'paired', id, variant: m.name, seed: seed * 100 + vi, ...s, chosen: { id, factors: 'one' }, options: { order: ['Before', 'After'], measure: 'Glucose (mmol/L)' }, mess: m };
  });
}
function oneSample(id, seed) {
  const r = rng(seed);
  const variants = [...MESS.filter(m => !m.zeroClash), { name: 'n=500', big: true }, { name: 'n=2', tiny: 2 }, { name: 'values equal to the fixed value', atMu: true, dec: 1 }];
  return variants.map((m, vi) => {
    const n = m.big ? 500 : m.tiny || r.int(8, 20);
    let v = draw(r, n, 5.4, 1, m); const mu = tf(5, m);
    if (m.atMu) v = v.map((x, i) => (i % 3 ? x : mu));
    const st = style(r, m), uid = ids(n, r, m, 'S'), H = holes(r, n, m), cells = [], left = [], keep = [];
    v.forEach((x, i) => { const t = text(x, st); if (H.miss.has(i)) cells.push(r.pick(MISSING)); else { cells.push(t.s); if (H.excl.has(i)) left.push({ row: i, col: 1, why: 'excluded', text: 'x' }); else keep.push(t.truth); } });
    const sheet = { layout: 'long' }; if (left.length) sheet.left = left;
    return { family: 'one-sample', id, variant: m.name, seed: seed * 100 + vi, cols: [{ name: 'Sample', cells: uid }, { name: 'pH', cells }], labels: { cols: [{ role: 'id' }, { role: 'measure' }], sheet },
      truth: { x: keep, mu }, chosen: { id, k: 1, factors: 'one', fixed: mu }, options: { order: ['pH'], measure: 'pH' }, mess: m };
  });
}
function twoWay(seed) {
  const r = rng(seed), id = 'twoway';
  const variants = [{ name: 'balanced clean' }, { name: 'balanced whitespace+NA', ws: true, na: 0.08 }, { name: 'unbalanced 3-9 per cell', unbal: true }, { name: 'unbalanced + exclusions', unbal: true, exclude: 0.1 },
    { name: 'decimal comma', euro: true, dec: 2 }, { name: 'huge scale', scale: 1e8, sig: true }, { name: 'tiny scale', scale: 1e-8, sig: true }, { name: 'offset 1e6', offset: 1e6, dec: 4 },
    { name: 'gene-name IDs', geneIds: true }, { name: 'integer ties', intTies: true, dec: 0 }, { name: '3x2 levels unbalanced', three: true, unbal: true }, { name: 'large n=480', big: true },
    { name: 'one cell n=1', single: true }, { name: 'strong interaction', inter: true }, { name: 'offset 1e9 with spread 1e-3', scale: 1e-3, offset: 1e9, dec: 6 }, { name: 'one combination empty', empty: true }];
  return variants.map((m, vi) => {
    const A = m.three ? ['Control', 'Low', 'High'] : ['Control', 'Drug'], B = ['Female', 'Male'];
    const rows = [];
    A.forEach((a, i) => B.forEach((b, j) => { const n = m.empty && i === 1 && j === 1 ? 0 : m.big ? 120 : m.single && i === 0 && j === 0 ? 1 : m.unbal ? r.int(3, 9) : 6;
      for (let k = 0; k < n; k++) rows.push({ a, b, v: tf(10 + 1.1 * i + 0.7 * j + (m.inter ? 2 * i * j : 0.3 * i * j) + 1.3 * r.normal(), m) }); }));
    const st = style(r, m), uid = ids(rows.length, r, m, 'M'), H = holes(r, rows.length, m), y = [], left = [], keep = [];
    rows.forEach((q, i) => { const t = text(q.v, st); if (H.miss.has(i)) y.push(r.pick(MISSING)); else { y.push(t.s); if (H.excl.has(i)) left.push({ row: i, col: 3, why: 'excluded', text: 'x' }); else keep.push({ a: q.a, b: q.b, y: t.truth }); } });
    const sheet = { layout: 'long' }; if (left.length) sheet.left = left;
    return { family: 'two-way', id, variant: m.name, seed: seed * 100 + vi, cols: [{ name: 'Mouse', cells: uid }, { name: 'Treatment', cells: rows.map(q => q.a) }, { name: 'Sex', cells: rows.map(q => q.b) }, { name: 'Weight (g)', cells: y }],
      labels: { cols: ['id', 'given', 'kind', 'measure'].map(role => ({ role })), sheet }, truth: { rows: keep, A, B }, chosen: { id, factors: 'two' }, options: { order: A }, mess: m };
  });
}
function repeated(id, seed) {
  const r = rng(seed);
  const variants = [{ name: 'clean k=3' }, { name: 'clean k=4', k: 4 }, { name: 'whitespace', ws: true }, { name: 'decimal comma', euro: true, dec: 2 }, { name: 'one subject missing a time (NA)', na: 0.08 },
    { name: 'manual exclusion', exclude: 0.08 }, { name: 'huge scale', scale: 1e8, sig: true }, { name: 'offset 1e6', offset: 1e6, dec: 4 }, { name: 'ties (halves)', ties: true, dec: 1 },
    { name: 'sphericity violated k=4', k: 4, nonSph: true }, { name: 'n=200 subjects', big: true }, { name: 'n=4 subjects', tiny: 4 }, { name: 'leading-zero IDs', zeroIds: true }];
  return variants.map((m, vi) => {
    const k = m.k || 3, n = m.big ? 200 : m.tiny || r.int(8, 16), names = Array.from({ length: k }, (_, j) => 'Day ' + (j * 7));
    const M = Array.from({ length: n }, () => { const s = r.normal() * 1.5; return names.map((_, j) => tf(10 + 0.6 * j + s * (m.nonSph ? 1 + j : 1) + (m.nonSph ? (j + 1) * 0.8 : 1) * r.normal(), m)); });
    const s = wideSheet(r, m, names, M, names.map(() => ({ role: 'measure' })), { layout: 'wide', differs: 'given', paired: true });
    return { family: 'repeated', id, variant: m.name, seed: seed * 100 + vi, cols: s.cols, labels: s.labels, truth: { rows: s.truth.rows, names }, chosen: { id, factors: 'one' }, options: {}, mess: m };
  });
}
/* nested: mice in cages, the treatment given per cage; the analysis on cage means (Tally's summary 'mean', cluster) */
function nested(seed) {
  const r = rng(seed), id = 'welch';
  const variants = [{ name: 'clean 4 cages x 3 mice' }, { name: 'unequal mice per cage 1-6', unequal: true }, { name: 'unequal + NA', unequal: true, na: 0.1 }, { name: 'unequal + exclusions', unequal: true, exclude: 0.1 },
    { name: 'decimal comma', euro: true, dec: 2 }, { name: 'whitespace', ws: true }, { name: 'huge scale', scale: 1e8, sig: true }, { name: 'offset 1e6', offset: 1e6, dec: 4 },
    { name: 'many cages (30 per arm)', many: true }, { name: 'gene-name mouse IDs', geneIds: true }, { name: 'large cage effect', icc: true }, { name: '2 cages per arm', two: true },
    { name: 'student t on cage means', student: true }, { name: 'triplicate wells per mouse declared', reps: 3 }];
  return variants.map((m, vi) => {
    const tid = m.student ? 'student' : id, rows = [];
    let mouse = 0;
    for (const [gi, g] of ['Vehicle', 'Drug'].entries()) {
      const cages = m.many ? 30 : m.two ? 2 : 4;
      for (let c = 0; c < cages; c++) { const ce = (m.icc ? 2.5 : 0.8) * r.normal(), nm = m.unequal ? r.int(1, 6) : 3;
        for (let k = 0; k < nm; k++) { mouse++; const base = 20 + 1.5 * gi + ce + r.normal();
          for (let w = 0; w < (m.reps || 1); w++) rows.push({ mouse, g, cage: g[0] + '-C' + (c + 1), v: tf(base + (m.reps ? 0.1 * r.normal() : 0), m) }); } }
    }
    const st = style(r, m), mids = ids(mouse, r, m, 'M'), H = holes(r, rows.length, m), y = [], left = [], keep = [];
    rows.forEach((q, i) => { const t = text(q.v, st); if (H.miss.has(i)) y.push(r.pick(MISSING)); else { y.push(t.s); if (H.excl.has(i)) left.push({ row: i, col: 3, why: 'excluded', text: 'x' }); else keep.push({ g: q.g, cage: q.cage, mouse: mids[q.mouse - 1], y: t.truth }); } });
    const sheet = { layout: 'long', differs: 'given', together: true, reached: 'holder' }; if (left.length) sheet.left = left; if (m.reps) sheet.readings = 'several';
    return { family: 'nested', id: tid, variant: m.name, seed: seed * 100 + vi,
      cols: [{ name: 'Mouse', cells: rows.map(q => mids[q.mouse - 1]) }, { name: 'Cage', cells: rows.map(q => q.cage) }, { name: 'Treatment', cells: rows.map(q => q.g) }, { name: 'Weight (g)', cells: y }],
      labels: { sheet, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }] }, truth: { rows: keep, names: ['Vehicle', 'Drug'], reps: !!m.reps },
      chosen: { id: tid, factors: 'one', summary: 'mean', cluster: true }, options: { order: ['Vehicle', 'Drug'] }, mess: m };
  });
}
function assoc(id, seed) {
  const r = rng(seed);
  const variants = [...MESS.filter(m => !m.zeroClash), { name: 'n=500', big: true }, { name: 'n=4', tiny: 4 }, { name: 'perfect line', perfect: true }, { name: 'n=12 heavy ties', intTies: true, dec: 0, n: 12 }];
  return variants.map((m, vi) => {
    const n = m.big ? 500 : m.tiny || m.n || r.int(10, 30);
    const M = Array.from({ length: n }, () => { const x = 25 + 4 * r.normal(); return [tf(x, m), tf(m.perfect ? 2 + 0.3 * x : 2 + 0.3 * x + 1.2 * r.normal(), m)]; });
    const s = wideSheet(r, m, ['Body weight (g)', 'Glucose (mmol/L)'], M, [{ role: 'measure' }, { role: 'measure' }], { differs: 'what' });
    const chosen = id === 'regression' ? { id, factors: 'one', k: 0, modelPredictors: ['Body weight (g)'], modelOutcome: 'Glucose (mmol/L)' } : { id, factors: 'one' };
    return { family: 'association', id, variant: m.name, seed: seed * 100 + vi, cols: s.cols, labels: s.labels, truth: { pairs: s.truth.rows }, chosen, options: {}, mess: m };
  });
}
/* yes/no outcome per animal in two groups (Fisher, chi-square); zero cells and small counts */
function counts(id, seed) {
  const r = rng(seed);
  const tables = [[9, 3, 3, 9], [5, 0, 1, 6], [0, 7, 6, 1], [12, 8, 5, 15], [1, 1, 1, 1], [20, 30, 25, 25], [3, 2, 0, 5], [40, 10, 12, 38], [0, 10, 0, 10], [8, 2, 2, 8], [150, 100, 90, 160], [2, 9, 7, 3], [6, 6, 6, 6]];
  return tables.map((t, vi) => {
    const m = { ws: vi % 3 === 1, na: vi % 4 === 2 ? 0.1 : 0, geneIds: vi % 5 === 3, exclude: vi % 6 === 4 ? 0.08 : 0 };
    const out = []; const push = (g, yes, k) => { for (let i = 0; i < k; i++) out.push([g, yes]); };
    push('Vehicle', 1, t[0]); push('Vehicle', 0, t[1]); push('Drug', 1, t[2]); push('Drug', 0, t[3]);
    const rows = r.shuffle(out), n = rows.length, uid = ids(n, r, m, 'M'), H = holes(r, n, m), y = [], left = [], keep = [];
    const yes = ['yes', 'Yes', 'YES', ' yes'], no = ['no', 'No', 'NO', 'no '];
    rows.forEach((q, i) => { if (H.miss.has(i)) y.push(r.pick(['NA', '', 'N/A'])); else { y.push(r.pick(m.ws ? (q[1] ? yes : no) : [q[1] ? 'yes' : 'no'])); if (H.excl.has(i)) left.push({ row: i, col: 2, why: 'excluded', text: 'x' }); else keep.push(q); } });
    const tab = [[0, 0], [0, 0]]; keep.forEach(([g, v]) => { tab[g === 'Vehicle' ? 0 : 1][v ? 0 : 1]++; });
    const sheet = { differs: 'what' }; if (left.length) sheet.left = left;
    return { family: 'contingency', id, variant: 'table ' + t.join('/') + (m.ws ? ' +case/space' : '') + (m.na ? ' +NA' : '') + (m.geneIds ? ' +gene IDs' : '') + (m.exclude ? ' +exclusions' : ''), seed: seed * 100 + vi,
      cols: [{ name: 'Mouse', cells: uid }, { name: 'Treatment', cells: rows.map(q => q[0]) }, { name: 'Tumour', cells: y }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }], sheet }, truth: { table: tab }, chosen: { id, factors: 'one' }, options: { order: ['Vehicle', 'Drug'], measure: 'Tumour' }, mess: m };
  });
}
function mcnemar(seed) {
  const r = rng(seed);
  const tables = [[2, 5, 2, 3], [10, 0, 4, 10], [5, 1, 1, 5], [0, 0, 3, 7], [20, 12, 3, 25], [1, 9, 2, 0], [8, 4, 4, 8], [30, 15, 25, 30], [3, 0, 0, 4], [6, 7, 1, 2], [0, 6, 0, 6], [12, 2, 9, 1]];
  return tables.map((t, vi) => {
    const m = { ws: vi % 3 === 1, na: vi % 4 === 2 ? 0.1 : 0, zeroIds: vi % 5 === 3 };
    const out = []; const push = (a, b, k) => { for (let i = 0; i < k; i++) out.push([a, b]); };
    push(1, 1, t[0]); push(1, 0, t[1]); push(0, 1, t[2]); push(0, 0, t[3]);
    const rows = r.shuffle(out), n = rows.length, uid = ids(n, r, m, 'M'), H = holes(r, n, m), c1 = [], c2 = [], keep = [];
    const yn = v => (m.ws ? r.pick(v ? ['yes', ' Yes', 'YES '] : ['no', 'No ', ' NO']) : v ? 'yes' : 'no');
    rows.forEach((q, i) => { if (H.miss.has(i)) { c1.push(yn(q[0])); c2.push(r.pick(['NA', ''])); } else { c1.push(yn(q[0])); c2.push(yn(q[1])); keep.push(q); } });
    return { family: 'contingency', id: 'mcnemar', variant: 'paired table ' + t.join('/') + (m.ws ? ' +case/space' : '') + (m.na ? ' +NA' : '') + (m.zeroIds ? ' +001 IDs' : ''), seed: seed * 100 + vi,
      cols: [{ name: 'Mouse', cells: uid }, { name: 'Week 1', cells: c1 }, { name: 'Week 4', cells: c2 }],
      labels: { cols: [{ role: 'id' }, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } },
      truth: { pairs: keep }, chosen: { id: 'mcnemar', factors: 'one' }, options: { order: ['Week 1', 'Week 4'] }, mess: m };
  });
}
function survival(seed) {
  const r = rng(seed);
  const variants = [{ name: 'clean' }, { name: 'heavy censoring', cens: 0.5 }, { name: 'tied times (whole weeks)', ties: true }, { name: 'ties + censoring', ties: true, cens: 0.35 }, { name: 'whitespace + case', ws: true },
    { name: 'NA times', na: 0.08 }, { name: 'exclusions', exclude: 0.08 }, { name: 'no censoring', cens: 0 }, { name: 'n=400', big: true }, { name: 'unbalanced 5 vs 40', unbal: true },
    { name: 'decimal comma times', euro: true, dec: 1 }, { name: 'leading-zero IDs', zeroIds: true }, { name: 'censored tied with events', tieCens: true }, { name: 'very different hazards', strong: true }];
  return variants.map((m, vi) => {
    const n1 = m.big ? 200 : m.unbal ? 5 : r.int(10, 25), n2 = m.big ? 200 : m.unbal ? 40 : r.int(10, 25), rows = [];
    for (const [g, n, h] of [['Control', n1, 0.1], ['Drug', n2, m.strong ? 0.02 : 0.06]]) for (let i = 0; i < n; i++) {
      let t = -Math.log(1 - r.u()) / h, c = m.cens === 0 ? Infinity : -Math.log(1 - r.u()) / (h * (m.cens ? m.cens / (1 - m.cens) : 0.3));
      let e = t <= c ? 1 : 0; let time = Math.min(t, c); if (m.allCens && g === 'Drug') e = 0;
      if (m.ties || m.tieCens) time = Math.max(1, Math.round(time / (m.tieCens ? 4 : 1)) * (m.tieCens ? 4 : 1)); else time = Math.round(time * 10) / 10 || 0.1;
      rows.push({ g, time, e });
    }
    const st = style(r, { dec: m.dec === undefined ? 1 : m.dec, euro: m.euro, ws: m.ws }), uid = ids(rows.length, r, m, 'P'), H = holes(r, rows.length, m), T = [], E = [], left = [], keep = [];
    rows.forEach((q, i) => { const t = text(q.time, st); const ev = m.ws ? r.pick(q.e ? ['yes', 'Yes ', ' YES'] : ['no', ' No', 'NO ']) : q.e ? 'yes' : 'no';
      if (H.miss.has(i)) { T.push(r.pick(['NA', ''])); E.push(ev); } else { T.push(t.s); E.push(ev); if (H.excl.has(i)) left.push({ row: i, col: 2, why: 'excluded', text: 'x' }); else keep.push({ g: q.g, t: t.truth, e: q.e }); } });
    const sheet = { layout: 'long' }; if (left.length) sheet.left = left;
    return { family: 'survival', id: 'kaplanmeier', variant: m.name, seed: seed * 100 + vi, cols: [{ name: 'Patient', cells: uid }, { name: 'Treatment', cells: rows.map(q => q.g) }, { name: 'Time (weeks)', cells: T }, { name: 'Relapsed', cells: E }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'time' }, { role: 'event' }], sheet }, truth: { rows: keep, names: ['Control', 'Drug'] }, chosen: { id: 'kaplanmeier' }, options: { order: ['Control', 'Drug'] }, mess: m };
  });
}
function fourpl(seed) {
  const r = rng(seed);
  const variants = [{ name: 'clean duplicates' }, { name: 'triplicates, noisy', reps: 3, noise: 3 }, { name: 'decreasing curve', down: true }, { name: 'NA wells', na: 0.08 }, { name: 'whitespace', ws: true },
    { name: 'decimal comma', euro: true, dec: 2 }, { name: 'exclusions', exclude: 0.06 }, { name: 'doses 1e-9 to 1e-5 M', molar: true, sig: true }, { name: 'large response scale 1e6', big: true }, { name: 'steep hill 3', hill: 3 },
    { name: 'shallow hill 0.6, 12 doses', hill: 0.6, wide: true }];
  return variants.map((m, vi) => {
    const doses = m.wide ? [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000, 3000] : [0.1, 0.3, 1, 3, 10, 30, 100, 300].map(d => (m.molar ? d * 1e-8 : d));
    const ec = m.molar ? 1e-7 : m.wide ? 20 : 10, hill = m.hill || 1.2, lo = m.big ? 1e5 : 2, hi = m.big ? 9.8e6 : 98, rows = [];
    for (const d of doses) for (let k = 0; k < (m.reps || 2); k++) { let y = lo + (hi - lo) / (1 + Math.pow(ec / d, hill)); if (m.down) y = hi + lo - y; rows.push({ d, y: y + (m.noise || 1.2) * (m.big ? 1e5 : 1) * r.normal() }); }
    const st = style(r, { dec: m.dec === undefined ? 3 : m.dec, euro: m.euro, ws: m.ws, sig: m.sig }), stD = style(r, { sig: true, euro: m.euro && false }), uid = rows.map((_, i) => 'W' + String(i + 1).padStart(2, '0'));
    const H = holes(r, rows.length, m), D = [], Y = [], left = [], keep = [];
    rows.forEach((q, i) => { const dt = text(q.d, stD), yt = text(q.y, st); D.push(dt.s); if (H.miss.has(i)) Y.push(r.pick(['NA', ''])); else { Y.push(yt.s); if (H.excl.has(i)) left.push({ row: i, col: 2, why: 'excluded', text: 'x' }); else keep.push([dt.truth, yt.truth]); } });
    const sheet = { layout: 'long', differs: 'what' }; if (left.length) sheet.left = left;
    return { family: 'dose-response', id: 'fourpl', variant: m.name, seed: seed * 100 + vi, cols: [{ name: 'Well', cells: uid }, { name: 'Dose (nM)', cells: D }, { name: 'Response (%)', cells: Y }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet }, truth: { pairs: keep }, chosen: { id: 'fourpl' }, options: {}, mess: m };
  });
}

/* parsing traps through Welch's t test: each probe writes some cells the way real sheets do and says what Tally may do with them.
   expect 'value': the cells must be read as the numbers they mean; 'value-or-refuse': read correctly or refused, never misread or dropped
   unsaid; 'refuse-or-note': the cell is not a number, so a refusal, or leaving it out with a count the user sees */
function parseProbes(seed) {
  const r = rng(seed), en = v => Math.round(v).toLocaleString('en-US');
  const probes = [
    { name: 'thousands separators beside numbers under 1000 (980, 1,250)', expect: 'value', mean: 1000, sd: 250, int: true, cell: v => (Math.abs(v) >= 1000 ? en(v) : String(Math.round(v))) },
    { name: 'thousands separators, every cell 1,000 to 9,999', expect: 'value', mean: 4000, sd: 1200, int: true, cell: v => en(Math.min(9999, Math.max(1000, v))), clamp: [1000, 9999] },
    { name: 'thousands separators, 10,000 and above', expect: 'value-or-refuse', mean: 25000, sd: 4000, int: true, cell: v => en(v) },
    { name: 'Unicode minus signs (\u2212)', expect: 'value-or-refuse', mean: -3, sd: 1.5, cell: v => (v < 0 ? '\u2212' + Math.abs(v).toFixed(2) : v.toFixed(2)) },
    { name: 'plus signs (+3.20)', expect: 'value', mean: 3, sd: 1, cell: v => (v >= 0 ? '+' + v.toFixed(2) : v.toFixed(2)) },
    { name: 'non-breaking spaces around numbers', expect: 'value', mean: 12, sd: 2, cell: v => '\u00a0' + v.toFixed(2) + '\u00a0' },
    { name: 'percent signs (12.50%)', expect: 'value-or-refuse', mean: 40, sd: 8, cell: v => v.toFixed(2) + '%' },
    { name: 'gene name in one measurement cell (MARCH1)', expect: 'refuse-or-note', mean: 12, sd: 2, bad: 'MARCH1' },
    { name: 'Excel date in one measurement cell (1-Mar)', expect: 'refuse-or-note', mean: 12, sd: 2, bad: '1-Mar' },
    { name: 'below-detection cells (<LOD)', expect: 'refuse-or-note', mean: 12, sd: 2, bad: '<LOD', badCount: 2 },
    { name: 'a unit typed in one cell (12 mg)', expect: 'refuse-or-note', mean: 12, sd: 2, bad: '12 mg' },
    { name: 'a 17-digit number in one cell', expect: 'refuse-or-note', mean: 12, sd: 2, bad: '12345678901234567' },
    { name: 'decimal comma with exponent (1,5e-3)', expect: 'value-or-refuse', mean: 0.002, sd: 0.0005, cell: v => (v * 1000).toFixed(2).replace('.', ',') + 'e-3' },
    { name: 'dot thousands with decimal comma (1.234,5)', expect: 'value-or-refuse', mean: 2000, sd: 400, cell: v => { const t = v.toFixed(1).split('.'); return Number(t[0]).toLocaleString('de-DE') + ',' + t[1]; } },
    { name: 'decimal commas mixed with decimal points', expect: 'value-or-refuse', mean: 12, sd: 2, cell: (v, i) => (i % 2 ? v.toFixed(2).replace('.', ',') : v.toFixed(2)) },
    { name: 'thin-space thousands (1\u2009250)', expect: 'value-or-refuse', mean: 4000, sd: 1000, int: true, cell: v => en(v).replace(',', '\u2009') },
    { name: 'group names with stray spaces (Drug , Vehicle)', expect: 'value', mean: 12, sd: 2, names: [' Vehicle', 'Drug  '] },
    { name: 'decimal comma column with 3-decimal values only (1,250; 2,375)', expect: 'value-or-refuse', mean: 2.5, sd: 0.6, cell: v => Math.min(9.999, Math.max(1.001, v)).toFixed(3).replace('.', ','), clamp: [1.001, 9.999] },
  ];
  return probes.map((pb, vi) => {
    const ids0 = [], gs = [], ys = [], left = [], truth = [[], []], noteRows = [];
    const badAt = new Set(); if (pb.bad) for (let k = 0; k < (pb.badCount || 1); k++) badAt.add(3 + k * 7);
    let row = 0;
    ['Vehicle', 'Drug'].forEach((g, gi) => {
      for (let i = 0; i < 10; i++, row++) {
        let v = pb.mean * (gi ? 1.15 : 1) + pb.sd * r.normal(); if (pb.int) v = Math.round(v); if (pb.clamp) v = Math.min(pb.clamp[1], Math.max(pb.clamp[0], v));
        if (!pb.int && !pb.cell) v = Number(v.toFixed(2));
        ids0.push('M' + (row + 1)); gs.push(pb.names ? pb.names[gi] : g);
        if (badAt.has(row)) { ys.push(pb.bad); noteRows.push(row); continue; }
        const c = pb.cell ? pb.cell(v, row) : v.toFixed(2); ys.push(c);
        const meant = pb.int ? Math.round(v) : Number(pb.cell ? (pb.name.startsWith('decimal comma with exp') ? (Number((v * 1000).toFixed(2)) * 1e-3) : pb.name.startsWith('decimal comma column') ? Math.min(9.999, Math.max(1.001, v)).toFixed(3) : pb.name.startsWith('dot thousands') ? v.toFixed(1) : v.toFixed(2)) : v.toFixed(2));
        truth[gi].push(Number(meant));
      }
    });
    return { family: 'parse', id: 'welch', variant: pb.name, seed: seed * 100 + vi, expect: pb.expect,
      cols: [{ name: 'Mouse', cells: ids0 }, { name: 'Treatment', cells: gs }, { name: 'Count (cells/uL)', cells: ys }], labels: L_LONG3({}),
      truth: { groups: truth, names: ['Vehicle', 'Drug'] }, chosen: { id: 'welch', factors: 'one' }, options: { order: ['Vehicle', 'Drug'], measure: 'Count (cells/uL)' }, mess: { parse: true } };
  });
}

/* every scenario, in a fixed order; base seed 20261216 */
export function scenarios(base = 20261216) {
  let s = base;
  const all = [
    ...twoGroup('welch', ++s), ...twoGroup('student', ++s), ...twoGroup('mannwhitney', ++s),
    ...paired('pairedt', ++s), ...paired('wilcoxon', ++s), ...paired('blandaltman', ++s),
    ...oneSample('onesample', ++s), ...oneSample('wilcoxon1', ++s),
    ...kGroup('welchanova', ++s), ...kGroup('anova', ++s), ...kGroup('kruskal', ++s),
    ...twoWay(++s), ...repeated('rmanova', ++s), ...repeated('friedman', ++s), ...nested(++s),
    ...assoc('pearson', ++s), ...assoc('spearman', ++s), ...assoc('regression', ++s),
    ...counts('fisher', ++s), ...counts('chisq', ++s), ...mcnemar(++s), ...survival(++s), ...fourpl(++s), ...parseProbes(++s),
  ];
  return all.map((x, i) => Object.assign({ key: `${String(i + 1).padStart(3, '0')}-${x.id}`, n: i + 1 }, x));
}
