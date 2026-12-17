// Job report-figures (5 Dec 2026) in the real page (Tally.html), Chromium. Daniel, 5 Dec 2026
// (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
// "make that table narrower"; "The results should be written under the methods"; "make the figures in there very clear and fill that space";
// "the 2 different graphs have different colored dots"; "The figures are tiny ... crunched up into the corners"; bracket ends.
// Run from tally/: node build.mjs && node --test tests/report-figures-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

async function report(width = 1440, height = 900) {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width, height } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE + '#example=silkworm-diets&page=report');
  await p.waitForFunction(() => window.TallyProjects.load().projects.some(x => x.example === 'silkdiets'), null, { timeout: 60000 });
  await p.waitForSelector('.rp-report [data-el="y-labels"] text', { timeout: 60000 });
  return { b, p, errors };
}
/* the figure drawn after a change, under any load (a fixed wait failed in a full run, 5 Dec 2026): the Journal box shows the chosen preset and
   the figure's markup is the same over two frames 120 ms apart */
async function settle(p, id) {
  if (id !== undefined) await p.waitForFunction(v => document.querySelector('select[aria-label="Journal"]').value === v, id, { timeout: 30000 });
  let last = null;
  for (let i = 0; i < 100; i++) {
    const now = await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { const s = document.querySelector('.fig svg'); r(s ? s.outerHTML.length + ':' + s.outerHTML.slice(-200) : ''); }))));
    if (now && now === last) return;
    last = now; await p.waitForTimeout(120);
  }
}
async function figures() {
  const o = await report();
  await o.p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.example === 'silkdiets'); window.TallyShell.openProject(pr.id, 'figures'); });
  await o.p.waitForSelector('.tfp .gts .gt svg', { timeout: 60000 });
  return o;
}

test('the report: Results directly under Methods in one column, the figure beside them; Table 2 with differences and Hedges\' g', async () => {
  const { b, p, errors } = await report();
  try {
    const r = await p.evaluate(() => {
      const col = document.querySelector('.rp-report .rtop .rcol'), secs = [...col.children].map(s => s.querySelector('h2') && s.querySelector('h2').textContent);
      const fig = document.querySelector('.rp-report .rtop .rfigs figure'), cb = col.getBoundingClientRect(), fb = fig.getBoundingClientRect();
      const res = col.querySelector('.res'), firstTable = res.querySelector('table'), lastPara = [...res.querySelectorAll(':scope > p')].pop();
      const t2 = res.querySelectorAll('table')[1];
      return { secs, beside: fb.left >= cb.right - 1 && fb.top < cb.top + 40, textFirst: lastPara.getBoundingClientRect().bottom <= firstTable.getBoundingClientRect().top + 1,
        head2: [...t2.querySelectorAll('th')].map(th => th.textContent), grp: [...t2.querySelectorAll('tr.tgrp')].map(tr => tr.textContent), row: [...t2.querySelectorAll('tbody tr:not(.tgrp)')][0].textContent };
    });
    assert.deepEqual(r.secs, ['Methods', 'Results']);
    assert.equal(r.beside, true, 'the figure beside Methods and Results');
    assert.equal(r.textFirst, true, 'the Results text, then its tables');
    assert.deepEqual(r.head2, ["Welch's t-test,\npair of diets", 'Difference\n(95% CI)', "Hedges' g\n(95% CI)", 'P']);
    assert.deepEqual(r.grp, ['Silk productivity (percentage points)', 'Cocoon weight (g)']);
    assert.equal(r.row, 'Blend minus Leaf3.011 (1.494 to 4.528)2.40 (0.90 to 3.84)0.0047');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the report\'s tables: headers wrap onto two lines and every column is only as wide as its content', async () => {
  const { b, p, errors } = await report();
  try {
    const r = await p.evaluate(() => [...document.querySelectorAll('.rp-report .res table')].map(t => {
      const heads = [...t.querySelectorAll('thead th')], lines = th => Math.round(th.getBoundingClientRect().height / parseFloat(getComputedStyle(th).lineHeight || '16'));
      /* each column: its width against the widest cell's own text width (measured with a range) */
      const cols = heads.map((th, i) => { const cells = [th, ...[...t.querySelectorAll('tbody tr:not(.tgrp)')].map(tr => tr.children[i])]; const need = Math.max(...cells.map(c => { const rg = document.createRange(); rg.selectNodeContents(c); return rg.getBoundingClientRect().width; })); return th.getBoundingClientRect().width - need; });
      return { twoLine: heads.filter(th => th.textContent.includes('\n')).every(th => th.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(th).fontSize)), spare: Math.max(...cols), width: t.getBoundingClientRect().width };
    }));
    assert.equal(r.length, 2);
    for (const t of r) { assert.equal(t.twoLine, true); assert.ok(t.spare <= 20, `a column ${t.spare.toFixed(0)} px wider than its content`); }
    assert.ok(r[0].width < 450 && r[1].width < 520, 'tables ' + r.map(t => t.width.toFixed(0)).join(', ') + ' px');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the report\'s figure fills its box at a readable size (1440 x 900 and 1366 x 768); P at the size of the axis numbers; panels alike', async () => {
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    const { b, p, errors } = await report(w, h);
    try {
      const r = await p.evaluate(() => {
        const box = document.querySelector('.rp-report .rfigs figure .svgbox'), svg = box.querySelector('svg'), sb = svg.getBoundingClientRect(), bb = box.getBoundingClientRect();
        const px = el => { const t = svg.querySelector(`[data-el="${el}"] text`); return t.getBoundingClientRect().height; };
        const size = el => [...svg.querySelectorAll(`[data-el="${el}"]`)].map(g => g.querySelector('text').getAttribute('font-size'));
        const fills = [...svg.querySelectorAll('[data-el="points"]')].map(g => [...new Set([...g.querySelectorAll('[fill]')].map(c => c.getAttribute('fill') + '/' + (c.getAttribute('fill-opacity') || 1)))].join());
        return { fill: sb.width / bb.width, tickPx: px('y-labels'), ticks: size('y-labels'), titles: size('y-title'), p: size('pairs'), fills };
      });
      assert.ok(r.fill > 0.97, `${w}: the figure fills ${Math.round(r.fill * 100)}% of its box`);
      assert.ok(r.tickPx >= 9, `${w}: axis numbers ${r.tickPx.toFixed(1)} px high on screen`);
      assert.deepEqual([...new Set(r.ticks)], ['9']); assert.deepEqual([...new Set(r.titles)], ['10']); assert.deepEqual([...new Set(r.p)], ['9'], 'P at the size of the numbers');
      assert.equal(new Set(r.fills).size, 1, 'one look for the points of both panels: ' + r.fills.join(' | '));
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test('Copy: Table 2 with its headers on one line each, its differences and Hedges\' g', async () => {
  const { b, p, errors } = await report();
  try {
    const out = await p.evaluate(async () => { let got = ''; const A = window.TallyApp; const was = A.copy; A.copy = t => { got = t; }; try { document.querySelector('#report button[aria-label="Copy"], #report .rp-acts button').click(); await new Promise(r => setTimeout(r, 1500)); } finally { A.copy = was; } return got; });
    assert.ok(out.includes("Welch's t-test, pair of diets\tDifference (95% CI)\tHedges' g (95% CI)\tP"), out.slice(0, 400));
    assert.ok(out.includes('Blend minus Leaf\t3.011 (1.494 to 4.528)\t2.40 (0.90 to 3.84)\t0.0047'));
    assert.ok(out.includes('Diet\tLarvae\tSilk productivity (%), mean (95% CI)\tCocoon weight (g), mean (95% CI)'));
    assert.ok(out.indexOf('Results') < out.indexOf('Table 1.') && out.indexOf("The difference and Hedges' g of every pair") < out.indexOf('Table 1.'));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Figures page: each graph tile shows its graph across the tile, not in a corner of an 89 mm page', async () => {
  const { b, p, errors } = await figures();
  try {
    const r = await p.evaluate(() => [...document.querySelectorAll('.tfp .gts .gt .gpic')].map(pic => {
      const s = pic.querySelector('svg'), pb = pic.getBoundingClientRect(), content = s.querySelector('[data-el="figure"]').getBoundingClientRect();
      return Math.max(content.width / pb.width, content.height / pb.height);
    }));
    assert.ok(r.length >= 4);
    for (const k of r) assert.ok(k > 0.85, 'a graph fills ' + Math.round(k * 100) + '% of its tile');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Figures page: Bracket ends beside the P value brackets: Flat, Short (chosen at first) and Long, for every panel', async () => {
  const { b, p, errors } = await figures();
  try {
    const row = await p.evaluate(() => { let r = [...document.querySelectorAll('.tfp *')].find(x => x.children.length === 0 && x.textContent.trim() === 'Bracket ends'); while (r && r.querySelectorAll('button').length < 3) r = r.parentElement; return r ? [...r.querySelectorAll('button')].map(x => [x.textContent, x.getAttribute('aria-pressed') || x.className]) : null; });
    assert.ok(row, 'a Bracket ends row');
    assert.deepEqual(row.map(x => x[0]), ['Flat', 'Short', 'Long']);
    const ends = () => p.evaluate(() => [...new Set([...document.querySelectorAll('.fig [data-el="pairs"] path')].map(x => x.getAttribute('data-ends')))].join());
    assert.equal(await ends(), 'short');
    for (const e of ['Long', 'Flat']) { await p.click(`.tfp button:text-is("${e}")`); await settle(p); assert.equal(await ends(), e.toLowerCase()); }
    const order = await p.evaluate(() => { const t = document.querySelector('.tfp').textContent; return t.indexOf('P value brackets') < t.indexOf('Bracket ends') && t.indexOf('Bracket ends') < t.indexOf('Error bars'); });
    assert.equal(order, true, 'beside the P choices');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* "check the spacing yourself on every preset" (Daniel, 5 Dec 2026); fix round (5 Dec): no text may touch on any preset. With every journal and both
   posters: no two straight text boxes intersect anywhere in the figure (across panels too); names at an angle stand at least their own height apart
   along the slope and clear of every straight text; no bracket line crosses any text, for Flat, Short and Long ends. */
async function textClash(p) {
  return p.evaluate(() => {
    const svg = document.querySelector('.fig svg'), out = [];
    const all = [...svg.querySelectorAll('text')].filter(t => t.textContent.trim() && t.closest('[data-el="figure"], [data-el="letter"]'));
    const rot = t => /rotate\(-45/.test(t.getAttribute('transform') || ''), box = t => t.getBoundingClientRect();
    const straight = all.filter(t => !rot(t) && !/rotate\(-90/.test(t.getAttribute('transform') || '')), slant = all.filter(rot);
    const hit = (A, B) => A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom;
    for (let i = 0; i < straight.length; i++) for (let j = i + 1; j < straight.length; j++) if (hit(box(straight[i]), box(straight[j]))) out.push(straight[i].textContent + ' / ' + straight[j].textContent);
    const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    for (const g of svg.querySelectorAll('[data-el="x-labels"]')) {
      const ts = [...g.querySelectorAll('text')].filter(rot);
      for (let i = 1; i < ts.length; i++) { const d = (box(ts[i]).right - box(ts[i - 1]).right) * Math.SQRT1_2, h = +ts[i].getAttribute('font-size') * k * 0.8; if (d < h) out.push('angled ' + ts[i - 1].textContent + ' / ' + ts[i].textContent); }
    }
    for (const t of slant) { const B = box(t); for (const u of straight) { const U = box(u); if (U.bottom > B.top + 1 && hit(B, U) && !/^[0-9.−-]+$/.test(u.textContent)) out.push('angled ' + t.textContent + ' / ' + u.textContent); } }
    /* bracket lines against text */
    const pts = path => { const d = path.getAttribute('d'), m = path.getScreenCTM(), seg = []; let x = 0, y = 0; for (const [, c, v] of d.matchAll(/([MHV])\s*([\d.\s-]+)/g)) { const n = v.trim().split(/\s+/).map(Number); const a = [x, y]; if (c === 'M') { [x, y] = n; continue; } if (c === 'H') x = n[0]; if (c === 'V') y = n[0]; seg.push([a, [x, y]]); } return seg.map(([a, b]) => [new DOMPoint(a[0], a[1]).matrixTransform(m), new DOMPoint(b[0], b[1]).matrixTransform(m)]); };
    for (const path of svg.querySelectorAll('[data-el="pairs"] path')) for (const [a, b] of pts(path)) {
      const L = { left: Math.min(a.x, b.x) - 0.5, right: Math.max(a.x, b.x) + 0.5, top: Math.min(a.y, b.y) - 0.5, bottom: Math.max(a.y, b.y) + 0.5 };
      for (const t of all) if (hit(L, box(t))) out.push('bracket line / ' + t.textContent);
    }
    return out;
  });
}
test('every preset, every bracket end: no text touches another text or a bracket line; panels never overlap', async () => {
  const { b, p, errors } = await figures();
  try {
    const all = [];
    for (const ends of ['Short', 'Long', 'Flat']) {
      await p.click('.tfp button:has-text("Graph & Stats")'); await p.click(`.tfp button:text-is("${ends}")`); await settle(p);
      await p.click('.tfp button:has-text("Page & Looks")');
      const ids = await p.$$eval('select[aria-label="Journal"] option', o => o.map(x => x.value));
      for (const id of ids) {
        await p.selectOption('select[aria-label="Journal"]', id); await settle(p, id);
        const bad = await textClash(p);
        const panels = await p.evaluate(() => { const f = [...document.querySelectorAll('.fig svg [data-el="figure"]')].map(g => g.getBoundingClientRect()); return f.some((A, i) => f.some((B, j) => j > i && A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1)); });
        /* round 2: names at an angle in one panel are at an angle in all */
        const mixed = await p.evaluate(() => new Set([...document.querySelectorAll('.fig svg [data-el="x-labels"]')].map(g => /rotate\(-45/.test(g.innerHTML))).size > 1);
        if (mixed) bad.push('names angled in one panel only');
        if (bad.length || panels) all.push(`${ends} ${id || 'Tally default'}: ${panels ? 'panels overlap; ' : ''}${[...new Set(bad)].join('; ')}`);
      }
      await p.selectOption('select[aria-label="Journal"]', '');
    }
    assert.deepEqual(all, []);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* job p-marks-layout (DECISIONS 5 Dec 2026: "P on figures: user picks Exact, Stars (* to ****) or Off"): Stars keep every preset and every
   bracket end clear of text; the stars and their levels reach the SVG and EPS files and the report; Off draws no bracket */
const starMarks = p => p.evaluate(() => [...document.querySelectorAll('.fig svg [data-el="pairs"] text')].map(t => t.textContent));
test('Stars: every preset, every bracket end, no text touches another text or a bracket line', async () => {
  const { b, p, errors } = await figures();
  try {
    await p.click('.tfp button:has-text("Graph & Stats")'); await p.click('.tfp button:text-is("Stars")'); await settle(p);
    assert.ok((await starMarks(p)).length && (await starMarks(p)).every(t => /^(\*{1,4}|ns)$/.test(t)), (await starMarks(p)).join());
    const all = [];
    for (const ends of ['Short', 'Long', 'Flat']) {
      await p.click('.tfp button:has-text("Graph & Stats")'); await p.click(`.tfp button:text-is("${ends}")`); await settle(p);
      await p.click('.tfp button:has-text("Page & Looks")');
      const ids = await p.$$eval('select[aria-label="Journal"] option', o => o.map(x => x.value));
      for (const id of ids) {
        await p.selectOption('select[aria-label="Journal"]', id); await settle(p, id);
        const bad = await textClash(p);
        if (!(await starMarks(p)).every(t => /^(\*{1,4}|ns)$/.test(t))) bad.push('not stars');
        if (bad.length) all.push(`${ends} ${id || 'Tally default'}: ${[...new Set(bad)].join('; ')}`);
      }
      await p.selectOption('select[aria-label="Journal"]', '');
    }
    assert.deepEqual(all, []);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Exact P, Stars, Off: the same in the caption, the SVG and EPS files and the report; Off draws no bracket', async () => {
  const { b, p, errors } = await figures();
  try {
    const file = async words => { await p.click('.tfp button.dl'); const [d] = await Promise.all([p.waitForEvent('download'), p.click(`.tfp .dlmenu button:text-is("${words}")`)]); return (await import('node:fs')).readFileSync(await d.path(), 'latin1'); };
    const cap = () => p.evaluate(() => document.querySelector('.tfp .centre > .cap').textContent);
    await p.click('.tfp button:has-text("Graph & Stats")');
    assert.ok((await starMarks(p)).every(t => t.startsWith('P ')), 'Exact at first');
    await p.click('.tfp button:text-is("Stars")'); await settle(p);
    const shown = await starMarks(p);
    assert.match(await cap(), /\* P < 0\.05, \*\* P < 0\.01, \*\*\* P < 0\.001, \*\*\*\* P < 0\.0001; ns, P ≥ 0\.05\./);
    const svg = await file('SVG');
    assert.deepEqual([...svg.matchAll(/data-mark="stars"[^>]*>([^<]*)</g)].map(m => m[1]).sort(), [...shown].sort());
    const eps = await file('EPS');
    assert.ok(eps.startsWith('%!PS-Adobe'), 'an EPS file');
    /* the report draws the same figure, with the same stars */
    await p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.example === 'silkdiets'); window.TallyShell.openProject(pr.id, 'report'); });
    await p.waitForSelector('.rp-report [data-el="pairs"] text', { timeout: 60000 });
    const rep = await p.evaluate(() => ({ marks: [...document.querySelectorAll('.rp-report [data-el="pairs"] text')].map(t => t.textContent), text: document.querySelector('.rp-report').textContent }));
    assert.ok(rep.marks.length && rep.marks.every(t => /^(\*{1,4}|ns)$/.test(t)), rep.marks.join());
    assert.ok(rep.text.includes('**** P < 0.0001'), 'the levels in the report legend');
    await p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.example === 'silkdiets'); window.TallyShell.openProject(pr.id, 'figures'); });
    await p.waitForSelector('.tfp .gts .gt svg', { timeout: 60000 });
    await p.click('.tfp button:has-text("Graph & Stats")'); await p.click('.tfp button:text-is("Off")'); await settle(p);
    assert.equal(await p.locator('.fig svg [data-el="pairs"]').count(), 0);
    assert.doesNotMatch(await cap(), /Brackets above|\*/);
    assert.equal(await p.locator('.tfp button:text-is("Flat")').count(), 0, 'no bracket ends without brackets');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* fix round (5 Dec 2026): the Journal box showed "Springer (Springer Nature journals-c" cut off; every name shows whole beside the chevron, the full
   name in the tooltip */
test('Journal box: every preset\'s name fits beside the chevron; the full name is its tooltip', async () => {
  const { b, p, errors } = await figures();
  try {
    await p.click('.tfp button:has-text("Page & Looks")');
    const bad = await p.evaluate(async () => {
      const sel = document.querySelector('select[aria-label="Journal"]'), out = [], cv = document.createElement('canvas').getContext('2d');
      for (const o of [...sel.options]) {
        sel.value = o.value; const cs = getComputedStyle(sel); cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const room = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), need = cv.measureText(o.textContent).width;
        const full = (window.TALLY_FIGURE_PRESETS.find(x => x.id === o.value) || {}).name;
        if (need > room) out.push(`${o.textContent}: ${need.toFixed(0)} > ${room.toFixed(0)} px`);
        if (full && o.title !== full) out.push(o.value + ': no tooltip with the full name');
      }
      return out;
    });
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* fix round (5 Dec 2026): the posters drew solid blue points while the journals' were see-through (a few points overlapping in a narrow panel):
   a few points per group (30 or fewer) are solid everywhere, so every preset has the same blue */
test('every preset draws the silkworm points in the same colour and opacity', async () => {
  const { b, p, errors } = await figures();
  try {
    await p.click('.tfp button:has-text("Page & Looks")');
    const ids = await p.$$eval('select[aria-label="Journal"] option', o => o.map(x => x.value)), seen = {};
    for (const id of ids) {
      await p.selectOption('select[aria-label="Journal"]', id); await settle(p, id);
      const look = await p.evaluate(() => [...new Set([...document.querySelectorAll('.fig svg [data-el="points"] circle')].map(c => c.getAttribute('fill') + '/' + (c.getAttribute('fill-opacity') || '1')))].join());
      (seen[look] = seen[look] || []).push(id || 'Tally default');
    }
    assert.equal(Object.keys(seen).length, 1, JSON.stringify(seen));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
