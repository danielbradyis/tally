// Draws the right panel's questions about the start day, the place and who measured (C20 to C30) as a diagram.
// It READS tally/source/web/panel.js (words, order of questions, skip rules) the way tests/panel-reads-labels.test.mjs
// does, and writes chart.md (Mermaid), chart.html (inline SVG laid out here) and, with --png, chart.png (Playwright).
// Job statechart-trial (28 Nov 2026), an experiment: tally/docs/jobs/statechart-trial/. No dependency beyond Node
// (Playwright only for --png). Run from anywhere: node tally/tools/panel-chart.mjs [--png]
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const OUT = path.join(tally, 'docs', 'jobs', 'statechart-trial');

/* ---------- 1. load the panel without a page ---------- */
const store = new Map();
const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx, C = P.columns, RQ = JSON.parse(JSON.stringify(P.RQ)), CQ = JSON.parse(JSON.stringify(P.CQ));
const adapter = fs.readFileSync(path.join(web, 'engine-adapter.js'), 'utf8');
const warnWords = code => { const m = adapter.match(new RegExp(code + ": '([^']*)'")); if (!m) throw new Error('no words for ' + code); return m[1]; };
const lineOf = (file, re) => { const L = fs.readFileSync(path.join(web, file), 'utf8').split('\n'); const i = L.findIndex(l => re.test(l)); if (i < 0) throw new Error('not found ' + re); return file + ':' + (i + 1); };
const plain = s => s.replace('{subjects}', 'subjects').replace('{holders}', 'holders').replace('{given}', 'what was given').replace('{holder}', 'holder').replace('{subject}', 'subject');

/* ---------- 2. derive the order of questions by asking the panel's own steps() ---------- */
const GROUP = ['C20', 'C21', 'C22', 'C23', 'C24', 'C25', 'C26', 'C27', 'C28', 'C29', 'C30'];
function sheet() {   /* 8 mice, one measurement, a group column: groups in rows, nothing in the title row */
  const t = { name: 't', rows: 45, cols: Array.from({ length: 4 }, (_, i) => ({ name: 'Column ' + (i + 1), cells: new Array(45).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const lines = ['Mouse ID\tDiet\tWeight (g)']; for (let i = 0; i < 8; i++) lines.push(`M${i + 1}\t${i % 2 ? 'Low' : 'High'}\t${21 + i * 0.2}`);
  G.paste(lines.join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  return t;
}
const FACTS = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet' } };
const stepsOf = (t, ans) => C.steps(t, ans, FACTS).filter(q => GROUP.includes(q));
const t0 = sheet();
const answersOf = q => (RQ[q].answers || []).map(a => a[0]);
/* the next question after q has been answered a: walk the panel's own list, as the panel does (the first not answered) */
function next(ans, q) { const s = stepsOf(t0, ans), i = s.indexOf(q); return s.slice(i + 1).find(x => !(x in ans)) || 'OUT'; }
const edges = new Map();   /* "from>to" -> answers */
const seen = new Set();
(function walk(ans, q) {
  const key = JSON.stringify([ans, q]); if (seen.has(key)) return; seen.add(key);
  const opts = answersOf(q).length ? answersOf(q) : ['next'];   /* C26: no answer, "Done" */
  for (const a of opts) {
    const ans2 = Object.assign({}, ans, { [q]: a }), n = next(ans2, q);
    const k = q + '>' + n; if (!edges.has(k)) edges.set(k, new Set()); edges.get(k).add(a);
    if (n !== 'OUT') walk(ans2, n);
  }
})({}, stepsOf(t0, {})[0]);

/* ---------- 3. check each skip rule against the code, so the dashed arrows are not guesses ---------- */
const skips = [];
function skipTest(label, setup, ans, absent, present) {
  const t = sheet(); setup(t);
  const s = C.steps(t, ans, FACTS);
  for (const q of absent) if (s.includes(q)) throw new Error('skip not firing: ' + label + ' ' + q);
  for (const q of present || []) if (!s.includes(q)) throw new Error('over-skip: ' + label + ' ' + q);
  skips.push(label);
}
skipTest('Date started in the title row', t => X.setLabel(t, 2, 'started', '1 Nov 2026'), {}, ['C20'], ['C21']);
skipTest('Where kept: one answer', t => X.setLabel(t, 2, 'kept', 'Room 2'), {}, ['C21'], ['C22', 'C24']);
skipTest('Where kept: several answers', t => { X.setLabel(t, 2, 'kept', 'Room 2'); X.setLabel(t, 1, 'kept', 'Room 3'); }, { C21: 'no' }, ['C26'], ['C27']);
skipTest('Measured by in the title row', t => X.setLabel(t, 2, 'by', 'Aoife, Ben'), {}, ['C28'], ['C30']);
skipTest('Measured by: one name', t => X.setLabel(t, 2, 'by', 'Aoife'), {}, ['C28', 'C30']);
skipTest('C28 answered Yes (one person; the answer kept as \'no\')', () => {}, { C28: 'no' }, ['C30']);
if (!C.steps(sheet(), { C28: 'yes' }, FACTS).includes('C30')) throw new Error('C30 never asked');   /* C28 "No": several people, kept as 'yes' */
{   /* C29: only with a room column in which every room holds one group */
  const t = sheet(); C.addColumn(t, 'Room', ['1', '2', '1', '2', '1', '2', '1', '2'].map((v, i) => (i % 2 ? '2' : '1')), 'above');
  if (!C.steps(t, { C21: 'no' }, FACTS).includes('C29')) throw new Error('C29 not asked with a room column that holds one group per room');
  if (C.steps(t, { C21: 'yes' }, FACTS).includes('C29')) throw new Error('C29 asked with one room');
}
if (C.steps(sheet(), { C21: 'no' }, FACTS).includes('C29')) throw new Error('C29 asked with no room column');

/* ---------- 4. the picture: boxes, arrows, answer labels ---------- */
const W = 300, FS = 13, LH = 17, CPL = 41;
const wrap = (s, n = CPL) => { const out = []; let line = ''; for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };
const LANE = { A: 170, B: 620, C: 1010, D: 1460 };
const nodes = {};
function node(id, lane, y, kind, head, body, w = W) {
  const lines = body.flatMap(b => wrap(b)); const h = (head ? 26 : 12) + lines.length * LH + 8;
  nodes[id] = { id, kind, head, lines, x: LANE[lane] - w / 2, y, w, h };
}
const q = id => { const t = plain(RQ[id].text); return [t].concat(RQ[id].eg ? [plain(RQ[id].eg)] : []); };
const R = [30, 120, 255, 410, 545, 680, 820];   /* rows */
node('IN', 'B', R[0], 'edge', '', ['Start: the measurement columns are picked (C1, C2)']);
node('C20', 'B', R[1], 'q', 'C20', q('C20'));
node('C21', 'B', R[2], 'q', 'C21', q('C21'));
node('C22', 'A', 0, 'q', 'C22', q('C22'));
node('C23', 'A', 0, 'q', 'C23', q('C23'));
node('C24', 'A', 0, 'q', 'C24', q('C24'));
node('C25', 'A', 0, 'q', 'C25', q('C25'));
node('C26', 'C', 0, 'q', 'C26', q('C26').concat(['The user marks the rows of each room, or picks a column that says the room.']));
node('C27', 'C', 0, 'q', 'C27', q('C27'));
node('C28', 'B', 0, 'q', 'C28', q('C28'));
node('C30', 'C', 0, 'q', 'C30', q('C30'));
node('OUT', 'B', 0, 'edge', '', ['Next: ' + plain(CQ.C11.neutral || CQ.C11.text) + ' (C11), the ID column (C4) and more questions, not in this group']);
node('C29', 'A', 0, 'q', 'C29', q('C29'));
/* what the answers lead to in the hand-over (handover.js conduct, conductRows): warnings amber, notes grey */
const warn = (id, lane, y, codes) => node(id, lane, y, 'warn', 'Warning in the result', codes.map(warnWords));
const note = (id, lane, y, head, lines) => node(id, lane, y, 'note', head, lines);
warn('W_start', 'D', R[1], ['start_days_not_allowed_for']);
warn('W_rooms', 'D', R[3], ['rooms_confounded_with_groups', 'room_holds_one_group', 'rooms_not_allowed_for']);
note('N_rooms', 'D', 0, 'Which one depends on the sheet', ['Each room holds one group: the first. Some rooms do: the second. Otherwise the third.', 'Conditions "Not known" (C27): a note.']);
warn('W_cond', 'D', 0, ['room_conditions_differed']);
warn('W_together', 'B', 0, ['groups_kept_together_in_place']);
note('N_place', 'B', 0, 'Note in the report', ['C24 Not known: placing not known', 'C25 No: holders not placed at random']);
warn('W_who', 'D', 0, ['measurer_confounded_with_groups', 'measurer_holds_one_group']);
note('N_who', 'D', 0, 'Note in the report', ['several people measured']);
note('N_unit', 'A', 0, 'Result', ['The room is the unit; no room warnings']);
const below = (a, b, gap) => a.y + a.h + gap;
nodes.C22.y = 440; nodes.C26.y = 440; nodes.W_rooms.y = nodes.C26.y;
nodes.N_rooms.y = below(nodes.W_rooms, nodes.N_rooms, 14); nodes.W_cond.y = below(nodes.N_rooms, nodes.W_cond, 16);
nodes.C27.y = nodes.W_cond.y;
nodes.C23.y = below(nodes.C22, nodes.C23, 60); nodes.C24.y = below(nodes.C23, nodes.C24, 60); nodes.C25.y = below(nodes.C24, nodes.C25, 70);
nodes.N_place.y = nodes.C24.y; nodes.W_together.y = nodes.C25.y;
const yC28 = Math.max(below(nodes.C25, nodes.C28, 0), below(nodes.C27, nodes.C28, 0)) + 120;
nodes.C28.y = yC28; nodes.C30.y = yC28; nodes.W_who.y = yC28; nodes.N_who.y = below(nodes.W_who, nodes.N_who, 18);
nodes.OUT.y = below(nodes.N_who, nodes.OUT, 0) > nodes.C28.y + 200 ? nodes.C28.y + 200 : nodes.C28.y + 200;
nodes.C29.y = nodes.OUT.y; nodes.N_unit.y = below(nodes.C29, nodes.N_unit, 40);

const port = (n, side, f = 0.5) => { const b = nodes[n]; return side === 'T' ? [b.x + b.w * f, b.y] : side === 'B' ? [b.x + b.w * f, b.y + b.h] : side === 'L' ? [b.x, b.y + b.h * f] : [b.x + b.w, b.y + b.h * f]; };
const ans = (a, n) => (n === 'next' ? 'Done' : (RQ[n.q] ? '' : ''));
/* answer words: read from the question; several answers to one target are joined */
const aword = (qid, a) => { if (a === 'next') return 'Done'; const f = (RQ[qid].answers || []).find(x => x[0] === a); return f ? f[1] : a; };
const label = (k) => { const [f] = k.split('>'); const set = [...edges.get(k)]; return set.map(a => aword(f, a)).join(', '); };
/* routes for each derived edge: [points, label position index], by "from>to" */
const bus = nodes.C28.y - 40;
const AR = nodes.C22.x + W;   /* right edge of lane A */
const busX = AR + 40;
const routes = {
  'C20>C21': () => [port('C20', 'B'), port('C21', 'T')],
  'C21>C22': () => [port('C21', 'L', 0.75), [nodes.C22.x + W / 2, port('C21', 'L', 0.75)[1]], port('C22', 'T')],
  'C21>C26': () => [port('C21', 'R', 0.3), [nodes.C26.x + W / 2, port('C21', 'R', 0.3)[1]], port('C26', 'T')],
  'C22>C23': () => [port('C22', 'B'), port('C23', 'T')],
  'C22>C24': () => [port('C22', 'L', 0.5), [nodes.C22.x - 28, port('C22', 'L', 0.5)[1]], [nodes.C22.x - 28, port('C24', 'L', 0.3)[1]], port('C24', 'L', 0.3)],
  'C23>C24': () => [port('C23', 'B'), port('C24', 'T')],
  'C24>C25': () => [port('C24', 'B', 0.3), port('C25', 'T', 0.3)],
  'C24>C28': () => [port('C24', 'R', 0.9), [busX, port('C24', 'R', 0.9)[1]], [busX, bus], [LANE.B, bus], port('C28', 'T')],
  'C25>C28': () => [port('C25', 'B', 0.5), [port('C25', 'B', 0.5)[0], bus], [LANE.B, bus], port('C28', 'T')],
  'C26>C27': () => [port('C26', 'B'), port('C27', 'T')],
  'C27>C28': () => [port('C27', 'B', 0.35), [port('C27', 'B', 0.35)[0], bus], [LANE.B, bus], port('C28', 'T')],
  'C28>C30': () => [port('C28', 'R', 0.5), port('C30', 'L', 0.5)],
  'C28>OUT': () => [port('C28', 'B', 0.3), port('OUT', 'T', 0.3)],
  'C30>OUT': () => [port('C30', 'B'), [port('C30', 'B')[0], nodes.OUT.y + nodes.OUT.h / 2], port('OUT', 'R')],
};
for (const k of edges.keys()) if (!routes[k]) throw new Error('the panel has an arrow the picture has no route for: ' + k);
for (const k of Object.keys(routes)) if (!edges.has(k)) throw new Error('the picture draws an arrow the panel does not have: ' + k);

const arrows = [];   /* {pts, cls, text, side} */
const TEXT = { 'C24>C28': 'Random, Not known', 'C22>C23': 'Yes', 'C22>C24': 'No', 'C28>OUT': 'Yes', 'C30>OUT': '' };
for (const k of edges.keys()) arrows.push({ pts: routes[k](), cls: 'flow', text: k in TEXT ? TEXT[k] : label(k), side: k === 'C28>OUT' ? 'L' : '', seg: { 'C24>C28': 1, 'C25>C28': 0, 'C27>C28': 0 }[k] });
/* outcome arrows (what each answer does in the hand-over; handover.js conduct): horizontal into the target's side */
const outH = (from, f, to, text, side = 'L') => { const p = port(from, 'R', f), n = nodes[to], y = Math.min(Math.max(p[1], n.y + 14), n.y + n.h - 14); arrows.push({ pts: [p, [n.x, p[1]].concat([]).slice(0, 2), [n.x, y]].filter((v, i, a) => i === 0 || i === a.length - 1 || p[1] !== y), cls: 'out', text }); };
const outH2 = (from, f, to, text, dx = 0) => { const p = port(from, 'R', f), n = nodes[to], y = Math.min(Math.max(p[1], n.y + 14), n.y + n.h - 14); arrows.push({ pts: p[1] === y ? [p, [n.x, y]] : [p, [p[0] + dx, p[1]], [p[0] + dx, y], [n.x, y]], cls: 'out', text }); };
outH2('C20', 0.5, 'W_start', 'Yes');
outH2('C26', 0.5, 'W_rooms', 'Done', 40);
outH2('C27', 0.5, 'W_cond', 'No');
outH2('C25', 0.4, 'W_together', 'Yes');
outH2('C24', 0.4, 'N_place', 'Not known');
outH2('C30', 0.3, 'W_who', aword('C30', 'yes') + ' / ' + aword('C30', 'some'));
outH2('C30', 0.8, 'N_who', aword('C30', 'no'), 40);
arrows.push({ pts: [port('C29', 'B', 0.5), port('N_unit', 'T', 0.5)], cls: 'out', text: 'Yes' });
/* skips: dashed, labelled with the title-row words read from the code */
const skipL = RQ.C20.fill.match(/"([^"]+)"/)[1], skipM = 'measured by';   /* the title row's field; C28 has no "fill" line since 28 Nov 2026 (job c30-people) */
const dash = (pts, text, at) => arrows.push({ pts, cls: 'skip', text, at });
const LBx = LANE.B - W / 2;
const yIN = nodes.IN.y + nodes.IN.h / 2;
dash([[LBx - 4, yIN], [LBx - 36, yIN], [LBx - 36, port('C21', 'L', 0.25)[1]], port('C21', 'L', 0.25)], 'skip C20 when the title row has "' + skipL + '"', [LBx - 44, yIN + 60, 'end']);
dash([port('C20', 'L', 0.5), [LBx - 80, port('C20', 'L', 0.5)[1]], [LBx - 80, nodes.C22.y - 22], [LANE.A + 60, nodes.C22.y - 22], [LANE.A + 60, nodes.C22.y]], 'skip C21 when "Where kept" has one answer', [LBx - 92, nodes.C21.y + nodes.C21.h + 40, 'end']);
dash([port('C21', 'R', 0.8), [LBx + W + 40, port('C21', 'R', 0.8)[1]], [LBx + W + 40, port('C27', 'L', 0.5)[1]], port('C27', 'L', 0.5)], 'skip C26 when "Where kept"|has several answers', [LBx + W + 34, nodes.C21.y + 150, 'end']);
dash([[LBx - 24, bus], [LBx - 24, nodes.C28.y - 16], [LANE.C, nodes.C28.y - 16], port('C30', 'T', 0.5)], 'skip C28 when "' + skipM + '" is filled', [LANE.B + 20, nodes.C28.y - 24, 'start']);
dash([port('C28', 'B', 0.75), [port('C28', 'B', 0.75)[0], nodes.OUT.y - 20], [port('OUT', 'T', 0.75)[0], nodes.OUT.y - 20], port('OUT', 'T', 0.75)], 'skip C30: see rule 2', [port('C28', 'B', 0.75)[0] + 8, nodes.C28.y + nodes.C28.h + 40, 'start']);
dash([port('OUT', 'L', 0.5), port('C29', 'R', 0.5)], 'C29 only if|each room holds|one group', [(AR + nodes.OUT.x) / 2, nodes.OUT.y + nodes.OUT.h / 2 - 34, 'middle']);

/* ---------- 5. write the SVG, HTML, Mermaid ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xs = Object.values(nodes).flatMap(n => [n.x, n.x + n.w]), ys = Object.values(nodes).flatMap(n => [n.y, n.y + n.h]);
const x0 = Math.min(...xs, ...arrows.flatMap(a => a.pts.map(p => p[0]))) - 14, x1 = Math.max(...xs) + 14, y0 = Math.min(...ys) - 14, y1 = Math.max(...ys) + 14;
const pathD = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
/* label sits on the longest segment's middle, on a white chip */
function labelAt(a) {
  if (a.seg !== undefined) { const p = a.pts[a.seg], r = a.pts[a.seg + 1]; const f = a.seg === 1 ? 0.8 : 0.5; return [p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f, false, a.seg]; }
  let best = 0, bi = 0; for (let i = 0; i < a.pts.length - 1; i++) { const d = Math.abs(a.pts[i + 1][0] - a.pts[i][0]) + Math.abs(a.pts[i + 1][1] - a.pts[i][1]); if (d > best) { best = d; bi = i; } }
  const p = a.pts[bi], r = a.pts[bi + 1]; return [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2, Math.abs(r[0] - p[0]) > Math.abs(r[1] - p[1]), bi];
}
const CLS = { flow: '#1d2b3a', out: '#b45309', skip: '#5b6775' };
let svg = '';
const labels = [];
for (const a of arrows) {
  svg += `<path d="${pathD(a.pts)}" fill="none" stroke="${CLS[a.cls]}" stroke-width="${a.cls === 'flow' ? 1.8 : 1.4}"${a.cls === 'skip' ? ' stroke-dasharray="6 5"' : ''} marker-end="url(#h-${a.cls})"/>`;
  if (a.text) labels.push(a);
}
for (const n of Object.values(nodes)) {
  const fill = n.kind === 'warn' ? '#fdf3e3' : n.kind === 'note' ? '#f1f4f7' : n.kind === 'edge' ? '#ffffff' : '#ffffff', stroke = n.kind === 'warn' ? '#b45309' : n.kind === 'note' ? '#8a97a6' : n.kind === 'edge' ? '#8a97a6' : '#1d2b3a';
  svg += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.kind === 'q' ? 10 : 8}" fill="${fill}" stroke="${stroke}" stroke-width="${n.kind === 'q' ? 1.6 : 1.2}"${n.kind === 'edge' ? ' stroke-dasharray="2 3"' : ''}/>`;
  let ty = n.y + 19;
  if (n.head) { svg += `<text x="${n.x + 12}" y="${ty}" class="h ${n.kind}">${esc(n.head)}</text>`; ty += 22; } else ty += 2;
  for (const l of n.lines) { svg += `<text x="${n.x + 12}" y="${ty}" class="t">${esc(l)}</text>`; ty += LH; }
}
for (const a of labels) {
  if (a.cls === 'skip') {
    const [lx, ly, anc] = a.at, parts = a.text.split('|');
    parts.forEach((p, i) => { svg += `<text x="${lx}" y="${ly + i * 15}" text-anchor="${anc}" class="s" fill="${CLS.skip}">${esc(p)}</text>`; });
    continue;
  }
  const [lx, ly, horiz] = labelAt(a), tw = a.text.length * 6.6 + 10;
  const cx = a.side === 'L' ? lx - tw / 2 - 6 : lx;
  svg += `<rect x="${cx - tw / 2}" y="${ly - 9}" width="${tw}" height="17" fill="#fff"/><text x="${cx}" y="${ly + 4}" text-anchor="middle" class="a" fill="${CLS[a.cls]}">${esc(a.text)}</text>`;
}
const defs = Object.entries(CLS).map(([k, c]) => `<marker id="h-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join('');
const vw = x1 - x0, vh = y1 - y0;

const rules = [
  ['When C20 to C27 are asked', 'only when something is compared between groups (`compares`, ' + lineOf('panel.js', /^  function compares/) + '); C28 also when the columns differ (' + lineOf('panel.js', /\(cmp \|\| labelsOf\(t\)\.sheet\.differs\) && \(!K\.measurers/) + ').'],
  ['C30 is asked only when', 'C28 is No, so several people (or the title row names two or more people), the groups are in rows not side by side, no "Measured by" column on the sheet says who measured which, and the title row does not name one person for each measurement column (`whoAsked`, ' + lineOf('panel.js', /^  const whoAsked/) + '; `rowGroups`, ' + lineOf('panel.js', /^  function rowGroups/) + '; `wholeColumns`, ' + lineOf('panel.js', /^  function wholeColumns/) + ').'],
  ['C29 is asked only when', 'several rooms, a room column and a group column are on the sheet, and every room holds one group (`roomsByGroup`, ' + lineOf('panel.js', /^  function roomsByGroup/) + '); it comes after the ID column, not straight after C27.'],
  ['Which room warning', 'chosen by the sheet, not by an answer: handover.js `conduct` (' + lineOf('handover.js', /^  function conduct\(/) + ').'],
  ['An answer is forgotten when', 'the sheet no longer bears it out, for example C26 when the room column is deleted (`check`, ' + lineOf('panel.js', /^  function check/) + ').'],
  ['Also in the title row, not drawn', 'a column with its own start day or its own measurer gives the warnings "start_day_confounded_with_comparison" and "measurer_confounded_with_comparison" and no question (' + lineOf('handover.js', /startPerColumn === true/) + ').'],
];
const legend = `<g transform="translate(${x0 + 10},${y1 - 6})"></g>`;
const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Start day, place and who measured: the questions C20 to C30</title><style>
body{margin:0;background:#fff;color:#2b3440;font-family:Lexend,Arial,Helvetica,sans-serif;font-weight:300}
.page{width:${Math.round(vw)}px;padding:14px 12px 18px}
h1{font-size:22px;font-weight:400;margin:0 0 4px;color:#1d2b3a}
.key{font-size:13px;color:#5b6775;margin:0 0 6px}
svg{display:block}text{font-family:Lexend,Arial,Helvetica,sans-serif}
.t{font-size:${FS}px;fill:#2b3440}.h{font-size:13px;font-weight:600;fill:#1d2b3a}.h.warn{fill:#b45309}.h.note{fill:#5b6775}.a{font-size:12.5px;font-weight:600}.s{font-size:12px}
ol{font-size:13.5px;line-height:1.45;margin:8px 0 0;padding-left:20px}li b{font-weight:600;color:#1d2b3a}
</style></head><body><div class="page">
<h1>Start day, place and who measured (C20 to C30)</h1>
<p class="key">Black arrows: the panel's next question, labelled by the answer. Dashed grey: a question skipped. Amber: a warning in the result; grey: a note in the report.</p>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${vw} ${vh}" width="${vw}" height="${vh}"><defs>${defs}</defs>${svg}</svg>
<ol>${rules.map(r => `<li><b>${esc(r[0])}:</b> ${esc(r[1].replace(/`/g, ''))}</li>`).join('')}</ol>
</div></body></html>`;

const mid = id => id.replace(/[^A-Za-z0-9]/g, '_');
let md = '```mermaid\nflowchart TD\n';
md += '  IN([Start: the measurement columns are picked])\n';
for (const id of GROUP) { const t = plain(RQ[id].text).replace(/"/g, "'"); md += `  ${id}["${id}: ${t}"]\n`; }
md += '  OUT([Next: C11 and later questions])\n';
md += '  IN --> C20\n  IN -. "skip C20: title row has date started" .-> C21\n';
for (const [k] of edges) { const [f, t] = k.split('>'); md += `  ${f} -->|"${label(k).replace(/"/g, "'")}"| ${t}\n`; }
md += '  C20 -. "skip C21: where kept has one answer" .-> C22\n  C21 -. "skip C26: where kept has several answers" .-> C27\n  C28 -. "skip C30: see rules" .-> OUT\n  OUT -. "only if each room holds one group" .-> C29\n';
const wcode = (id, codes) => `  ${id}["${codes.map(c => warnWords(c).replace(/"/g, "'")).join('<br>')}"]:::warn\n`;
md += wcode('W_start', ['start_days_not_allowed_for']) + '  C20 -->|Yes| W_start\n';
md += wcode('W_rooms', ['rooms_confounded_with_groups', 'room_holds_one_group', 'rooms_not_allowed_for']) + '  C26 -->|Done| W_rooms\n';
md += wcode('W_cond', ['room_conditions_differed']) + '  C27 -->|No| W_cond\n';
md += wcode('W_together', ['groups_kept_together_in_place']) + '  C25 -->|Yes| W_together\n';
md += wcode('W_who', ['measurer_confounded_with_groups', 'measurer_holds_one_group']) + '  C30 -->|"' + aword('C30', 'yes') + ' / ' + aword('C30', 'some') + '"| W_who\n';
md += '  N_place["Note: holders not placed at random; placing not known"]\n  C24 -->|Not known| N_place\n  C25 -->|No| N_place\n';
md += '  N_who["Note: several people measured"]\n  C30 -->|"' + aword('C30', 'no') + '"| N_who\n  N_unit["Result: the room is the unit"]\n  C29 -->|Yes| N_unit\n';
md += '  classDef warn fill:#fdf3e3,stroke:#b45309\n```\n\nMade by tally/tools/panel-chart.mjs from tally/source/web/panel.js. Rules under the picture are in chart.html.\n';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'chart.md'), md);
fs.writeFileSync(path.join(OUT, 'chart.html'), html);
console.log('questions', GROUP.length, 'arrows', edges.size, 'skips checked', skips.length, 'size', Math.round(vw), 'x', Math.round(vh));
if (process.argv.includes('--png')) {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: Math.round(vw) + 24, height: 800 }, deviceScaleFactor: 2 });
  await pg.goto('file://' + path.join(OUT, 'chart.html'));
  await pg.screenshot({ path: path.join(OUT, 'chart.png'), fullPage: true });
  await b.close();
}
