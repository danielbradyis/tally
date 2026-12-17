// The figure menu in Chromium (job figure-menu, 28 Nov 2026): each released function the menu gained, used as a
// person would. Builds the page first. Needs Playwright. MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;
const skip = chromium ? false : 'Playwright is not installed';

async function open(hash = '') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await (await dashFirst(p)).goto(url + hash);
  return { b, p, errors };
}
const fig0 = p => p.evaluate(() => window.figurePage.state.figures[0]);
const pointsOf = (p, item) => p.evaluate(i => window.figurePage.api.last().items[i].points, item);
/* the screen position of a point of panel `item` (group g, point k), for a click on it */
const at = (p, item, g, k) => p.evaluate(([i, gi, ki]) => {
  const svg = document.querySelector('.fig svg.g'), it = window.figurePage.api.last().items[i], q = it.points.find(x => x.g === gi && x.k === ki);
  const mm = 72 / 25.4, pt = svg.createSVGPoint(); pt.x = it.x * mm + q.x; pt.y = it.y * mm + q.y;
  const s = pt.matrixTransform(svg.getScreenCTM()); return { x: s.x, y: s.y };
}, [item, g, k]);

test('Overlap: in a line, scattered, side by side', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.tabs >> text=Points & Lines');   // tab renamed (job figure-fix, 5 Dec 2026)
    await p.click('.form >> text=In a line');
    assert.equal((await fig0(p)).panels[0].d.points.spread, 'none');
    assert.equal(new Set((await pointsOf(p, 0)).filter(q => q.g === 0).map(q => q.x.toFixed(2))).size, 1);
    await p.click('.form >> text=Side by side');
    assert.ok(new Set((await pointsOf(p, 0)).filter(q => q.g === 0).map(q => q.x.toFixed(2))).size > 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});


test('Fill and outline: a colour and how see-through each is, for every group when none is picked', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    await p.click('[aria-label="Fill"] >> [aria-label="Vermilion"]');
    await p.fill('[aria-label="Fill see-through (%)"]', '40'); await p.press('[aria-label="Fill see-through (%)"]', 'Enter');
    await p.click('[aria-label="Outline"] >> [aria-label="Black"]');
    await p.fill('[aria-label="Outline see-through (%)"]', '25'); await p.press('[aria-label="Outline see-through (%)"]', 'Enter');
    const m = (await fig0(p)).panels[0].d.marks.groups;
    assert.deepEqual(Object.keys(m), ['0', '1', '2']);
    assert.deepEqual([m[2].fill, m[2].alpha, m[2].outline, m[2].outlineAlpha], ['#d55e00', 0.6, '#000000', 0.75]);
    const svg = await p.evaluate(() => window.figurePage.api.last().svg);
    assert.equal((svg.match(/fill="#d55e00" stroke="#000000" stroke-width="0.5" fill-opacity="0.6" stroke-opacity="0.75"/g) || []).length, 18);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Hide points: pick on the graph hides a point from view, the caption says it still counts; a second click shows it', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    const before = (await p.evaluate(() => window.figurePage.api.last().svg)).match(/<circle/g).length;
    await p.click('.form [aria-label="Hide points"]');
    const xy = await at(p, 0, 1, 2);
    await p.mouse.click(xy.x, xy.y);
    assert.deepEqual(JSON.parse(JSON.stringify((await fig0(p)).panels[0].d.marks.points)), { '1:2': { hidden: true } });
    assert.equal((await p.evaluate(() => window.figurePage.api.last().svg)).match(/<circle/g).length, before - 1);
    assert.match(await p.textContent('.cap'), /1 point is hidden\. All statistics include it\./);
    assert.equal(await p.locator('.guides circle.hid').count(), 1);
    const n = await p.evaluate(() => window.figurePage.api.last().items[0].numbers[1].n);
    assert.equal(n, 6, 'the hidden point still counts');
    const xy2 = await at(p, 0, 1, 2);
    await p.mouse.click(xy2.x, xy2.y);
    assert.equal((await p.evaluate(() => window.figurePage.api.last().svg)).match(/<circle/g).length, before);
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => window.figurePage.ui.pick), null);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Ring points: a picked point gets a ring; its value and the numbers do not change', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    const nums = await p.evaluate(() => JSON.stringify(window.figurePage.api.last().items[0].numbers));
    await p.click('.form [aria-label="Ring points"]');
    const xy = await at(p, 0, 0, 0);
    await p.mouse.click(xy.x, xy.y);
    assert.equal((await fig0(p)).panels[0].d.marks.points['0:0'].ring, true);
    assert.ok(/<circle[^>]*fill="none" stroke="#000000"/.test(await p.evaluate(() => window.figurePage.api.last().svg)), 'a ring');
    assert.equal(await p.evaluate(() => JSON.stringify(window.figurePage.api.last().items[0].numbers)), nums);
    assert.equal(await p.textContent('.form .pk.on + .n0'), '1');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Axes: group name size and x title (x axis); y title, title size and number size (y axis)', { skip }, async () => {
  const { b, p, errors } = await open('#tab=axes&axis=x');
  try {
    const svg = () => p.evaluate(() => window.figurePage.api.last().svg);
    await p.fill('[aria-label="Name size"]', '15'); await p.press('[aria-label="Name size"]', 'Enter');
    assert.ok(/font-size="15" text-anchor="middle" font-weight="bold">Leaf</.test(await svg()), 'group names 15 pt');
    await p.fill('[aria-label="x title"]', 'Diet <b>'); await p.press('[aria-label="x title"]', 'Enter');
    assert.ok((await svg()).includes('>Diet &lt;b&gt;<'), 'typed text is escaped');
    await p.click('.form >> text=Y axis');
    await p.fill('[aria-label="y title"]', 'Silk (%)'); await p.press('[aria-label="y title"]', 'Enter');
    assert.ok((await svg()).includes('>Silk (%)<'));
    await p.fill('[aria-label="Title size"]', '10'); await p.press('[aria-label="Title size"]', 'Enter');
    assert.ok(/<g data-el="y-title"><text[^>]*font-size="10"[^>]*>Silk \(%\)</.test(await svg()), 'title 10 pt');
    await p.fill('[aria-label="Number size"]', '8'); await p.press('[aria-label="Number size"]', 'Enter');
    const ticks = await p.evaluate(() => [...document.querySelectorAll('.fig svg.g [data-el="y-labels"] text')].map(t => +t.getAttribute('font-size')));
    assert.ok(ticks.every(s => s === 8));
    const st = (await fig0(p)).style;
    assert.deepEqual([st.group, st.title, st.tick], [15, 10, 8]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Key: the groups with their marks; place, own names, text size, frame and order', { skip }, async () => {
  const { b, p, errors } = await open('#tab=page');
  try {
    const svg = () => p.evaluate(() => window.figurePage.api.last().svg);
    const legend = async () => { const m = /<g data-el="legend">([\s\S]*?)<\/g>/.exec(await svg()); return m ? m[1] : null; };
    assert.equal(await legend(), null);
    await p.click('[aria-label="Key"]');
    let lg = await legend();
    assert.ok(lg && /<rect/.test(lg), 'a framed key');
    assert.deepEqual([...lg.matchAll(/<text[^>]*>([^<]*)</g)].map(x => x[1]), ['Leaf', 'Blend', 'Pellet']);
    await p.fill('[aria-label="Name 1"]', 'Fresh leaf'); await p.press('[aria-label="Name 1"]', 'Enter');
    await p.click('.form >> text=A to Z');
    lg = await legend();
    assert.deepEqual([...lg.matchAll(/<text[^>]*>([^<]*)</g)].map(x => x[1]), ['Blend', 'Fresh leaf', 'Pellet']);
    assert.ok((await svg()).includes('>Leaf<'), 'the x axis keeps the group’s own name');
    await p.fill('[aria-label="Key text size"]', '9'); await p.press('[aria-label="Key text size"]', 'Enter');
    assert.ok(/font-size="9"/.test(await legend()));
    await p.click('.form >> text=None');
    assert.equal(/<rect/.test(await legend()), false);
    const w0 = await p.evaluate(() => window.figurePage.api.last().items[0].w);
    await p.click('.form >> text=Right');
    assert.ok(await p.evaluate(() => window.figurePage.api.last().items[0].w) > w0, 'a key at the right widens the graph');
    await p.click('.form >> text=Inside');
    assert.ok(await legend());
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Looks: save the look, use it on a new figure with another graph type, export it, import it back; a bad file changes nothing', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    await p.click('[aria-label="Fill"] >> [aria-label="Pink"]');
    await p.click('.tabs >> text=Axes & Labels');   // Axis lines moved to Axes & Labels (job figure-fix, 5 Dec 2026)
    await p.fill('[aria-label="Axis lines"]', '1.5'); await p.press('[aria-label="Axis lines"]', 'Enter');
    await p.click('.tbar .lk');
    await p.fill('[aria-label="Look name"]', 'Poster');
    await p.click('.lkmenu >> text=Save this look');
    assert.match(await p.textContent('.stat.ok'), /Saved the look Poster/);
    const stored = JSON.parse(await p.evaluate(() => localStorage.getItem('tally.figures.looks')));
    assert.equal(stored[0].name, 'Poster');
    // a new figure, its first panel a box plot
    await p.keyboard.press('Escape');
    await p.click('.more'); await p.click('.menu >> text=New figure');
    await p.click('.tabs >> text=Graph');
    await p.click('[data-graph="box"]');   // the graph picker replaced the Graph list; three groups: box under Other graphs (job figure-fix, 5 Dec 2026)
    await p.click('.tbar .lk');
    await p.click('.lkmenu >> text=Poster');
    const f = await p.evaluate(() => window.figurePage.state.figures[1]);
    assert.equal(f.panels[0].d.graph, 'box');
    assert.equal(f.panels[0].d.marks.groups[0].fill, '#cc79a7');
    assert.equal(f.style.line, 1.5);
    assert.ok((await p.evaluate(() => window.figurePage.api.last().svg)).includes('fill="#cc79a7"'));
    // export: a small JSON file
    await p.click('.tbar .lk');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[aria-label="Export Poster"]')]);
    assert.equal(dl.suggestedFilename(), 'Poster.tally-look.json');
    const text = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
    const look = JSON.parse(text);
    assert.equal(look.tally, 'look');
    // delete, then import it back
    await p.click('[aria-label="Delete Poster"]');
    assert.equal(await p.locator('.lkmenu .lkname').count(), 0);
    await p.setInputFiles('.lkmenu input[type=file]', { name: 'Poster.tally-look.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await p.waitForSelector('.stat.ok');
    assert.match(await p.textContent('.stat.ok'), /Added the look Poster/);
    if (!(await p.isVisible('.lkmenu'))) await p.click('.tbar .lk');
    await p.setInputFiles('.lkmenu input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(Object.assign({}, look, { name: '<img src=x onerror=alert(1)>' }))) });
    await p.waitForSelector('.stat:not(.ok)');
    assert.match(await p.textContent('.stat'), /not a Tally look, so nothing changed/);
    assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem('tally.figures.looks'))).length, 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Applies to: click a group, Ctrl-click a second; shape, size and fill go to those two only; the list adds one; x takes one away', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    let xy = await at(p, 0, 0, 1);
    await p.mouse.click(xy.x, xy.y);
    assert.equal(await p.evaluate(() => window.figurePage.ui.tab), 'points', 'a click on a point opens Data points');
    xy = await at(p, 0, 1, 1);
    await p.keyboard.down('Control'); await p.mouse.click(xy.x, xy.y); await p.keyboard.up('Control');
    assert.deepEqual(await p.evaluate(() => window.figurePage.ui.sel.groups), [0, 1]);
    assert.equal(await p.locator('.guides rect.s').count(), 2, 'a box round each picked group');
    assert.deepEqual(await p.locator('.r.apl .chip').allTextContents(), ['Leaf×', 'Blend×']);
    await p.selectOption('[aria-label="Shape"]', 'triangle');
    await p.fill('[aria-label="Size"]', '3'); await p.press('[aria-label="Size"]', 'Enter');
    await p.click('[aria-label="Fill"] >> [aria-label="Black"]');
    const m = (await fig0(p)).panels[0].d.marks.groups;
    assert.deepEqual(Object.keys(m), ['0', '1']);
    assert.deepEqual([m[0].shape, m[0].size, m[0].fill, m[1].shape], ['triangle', 3, '#000000', 'triangle']);
    assert.equal((await p.evaluate(() => window.figurePage.api.last().svg)).match(/<path[^>]*fill="#000000"[^>]*stroke="#ffffff"/g).length, 12, 'six triangles in each picked group');
    await p.click('[aria-label="Take Leaf away"]');
    assert.deepEqual(await p.evaluate(() => window.figurePage.ui.sel.groups), [1]);
    await p.selectOption('[aria-label="Add a group"]', '2');
    assert.deepEqual(await p.evaluate(() => window.figurePage.ui.sel.groups), [1, 2]);
    // a click away from every point: back to all groups
    const box = await p.locator('.fig [data-el="figure"][data-item="0"]').boundingBox();
    await p.mouse.click(box.x + 3, box.y + 3);
    assert.equal(await p.evaluate(() => window.figurePage.ui.sel), null);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Label a point: pick it, type; the word stands beside the point, escaped; a result-like label is refused', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    assert.equal(await p.isDisabled('[aria-label="Label"]'), true, 'nothing to label until a point is picked');
    await p.click('[aria-label="Label a point"]');
    const xy = await at(p, 0, 2, 3);
    await p.mouse.click(xy.x, xy.y);
    await p.fill('[aria-label="Label"]', 'Larva 7 <i>'); await p.press('[aria-label="Label"]', 'Enter');
    assert.equal((await fig0(p)).panels[0].d.labels['2:3'], 'Larva 7 <i>');
    const svg = await p.evaluate(() => window.figurePage.api.last().svg);
    const m = /<g data-el="labels"><text x="([\d.]+)" y="([\d.]+)"[^>]*>Larva 7 &lt;i&gt;<\/text><\/g>/.exec(svg);
    assert.ok(m, 'the label, escaped');
    const pt = (await pointsOf(p, 0)).find(q => q.g === 2 && q.k === 3);
    assert.ok(+m[1] > pt.x && +m[1] - pt.x < 10 && Math.abs(+m[2] - pt.y) < 6, 'beside its point');
    await p.fill('[aria-label="Label"]', 'P < 0.05'); await p.press('[aria-label="Label"]', 'Enter');
    assert.match(await p.textContent('.stat'), /cannot read like a result/);
    assert.equal((await fig0(p)).panels[0].d.labels['2:3'], 'Larva 7 <i>');
    await p.fill('[aria-label="Label"]', ''); await p.press('[aria-label="Label"]', 'Enter');
    assert.equal((await fig0(p)).panels[0].d.labels, undefined);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Reference lines: average of every value, a typed value with its word, a normal range; style, colour, thickness', { skip }, async () => {
  const { b, p, errors } = await open('#tab=lines');
  try {
    const refs = async () => { const m = /<g data-el="reference-lines">([\s\S]*?)<\/g>/.exec(await p.evaluate(() => window.figurePage.api.last().svg)); return m ? m[1] : ''; };
    await p.check('.ck >> text=Average line');
    let r = await refs();
    const all = await p.evaluate(() => window.TALLY_SILKWORM.measures[0].groups.flatMap(g => g.values));
    const mean = all.reduce((a, v) => a + v, 0) / all.length;
    const it = await p.evaluate(() => { const i = window.figurePage.api.last().items[0]; return { plot: i.plot, axis: i.axisNow }; });
    const y = +/<line[^>]* y1="([\d.]+)"/.exec(r)[1], pt = 72 / 25.4;
    const want = (it.plot.y + it.plot.h) * pt - (mean - it.axis.from) / (it.axis.to - it.axis.from) * it.plot.h * pt;
    assert.ok(Math.abs(y - want) < 0.5, `average line at the mean of all ${all.length} values (${y} against ${want})`);
    assert.ok(r.includes('>Average<'));
    await p.click('.form >> text=Dashed');
    await p.fill('[aria-label="Line thickness"]', '2'); await p.press('[aria-label="Line thickness"]', 'Enter');
    await p.click('[aria-label="Line colour"] >> [aria-label="Pink"]');
    r = await refs();
    assert.ok(/stroke="#cc79a7" stroke-width="2" stroke-dasharray="10 6"/.test(r), 'dashed, pink, 2 pt');
    await p.check('.ck >> text=Line at a value I type');
    await p.fill('[aria-label="Line at"]', '16'); await p.press('[aria-label="Line at"]', 'Enter');
    await p.fill('[aria-label="Line word"]', 'Target'); await p.press('[aria-label="Line word"]', 'Enter');
    await p.check('.ck >> text=Normal range lines');
    await p.fill('[aria-label="Range from"]', '11'); await p.press('[aria-label="Range from"]', 'Enter');
    await p.fill('[aria-label="Range to"]', '30'); await p.press('[aria-label="Range to"]', 'Enter');
    r = await refs();
    assert.equal((r.match(/<line/g) || []).length, 4, 'average, value, two range lines');
    assert.ok(r.includes('>Target<'));
    const ax = await p.evaluate(() => window.figurePage.api.last().items[0].axisNow);
    assert.ok(ax.to >= 30, 'the axis reaches the range line typed');
    const d = (await fig0(p)).panels[0].d.refs;
    assert.deepEqual([d.value.at, d.value.label, d.range.from, d.range.to, d.average.style], [16, 'Target', 11, 30, 'dashed']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Make the same: panel B takes A’s graph type, points and colours; keeps its own measure, axis and titles', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    await p.click('[aria-label="Fill"] >> [aria-label="Black"]');
    await p.click('.tabs >> text=Graph');
    await p.click('[data-graph="bardots"]');   // the graph picker (job figure-fix, 5 Dec 2026)
    await p.click('.fig [data-el="figure"][data-item="1"]');
    await p.click('.tabs >> text=Axes');
    await p.fill('[aria-label="y title"]', 'Weight (g)'); await p.press('[aria-label="y title"]', 'Enter');
    await p.click('.tabs >> text=Page');
    await p.click('.form >> button:text-is("Make the same")');
    const f = await fig0(p);
    assert.equal(f.panels[1].d.graph, 'bardots');
    assert.equal(f.panels[1].d.marks.groups[2].fill, '#000000');
    assert.equal(f.panels[1].measure, 'cocoon');
    assert.equal(f.panels[1].d.titles.y, 'Weight (g)');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Lines between points (still 08): a numbered list, the prompt for the second point, its first point ringed; style, colour, thickness, arrows, word; delete', { skip }, async () => {
  const { b, p, errors } = await open('#tab=lines');
  try {
    const lines = async () => { const m = /<g data-el="point-lines">([\s\S]*?)<\/g>/.exec(await p.evaluate(() => window.figurePage.api.last().svg)); return m ? m[1] : ''; };
    await p.click('.form >> text=Pick points on the graph');
    assert.match(await p.textContent('.form .prompt'), /^Pick the first point for line 1$/);
    let xy = await at(p, 0, 0, 0); await p.mouse.click(xy.x, xy.y);
    assert.match(await p.textContent('.form .prompt'), /^Pick the second point for line 1$/);
    assert.equal(await p.locator('.guides circle.first').count(), 1, 'the first point is ringed');
    xy = await at(p, 0, 2, 1); await p.mouse.click(xy.x, xy.y);
    assert.deepEqual(JSON.parse(JSON.stringify((await fig0(p)).panels[0].d.links)), [{ a: '0:0', b: '2:1', style: 'solid' }]);
    assert.deepEqual(await p.locator('.form .lnlist .lnname').allTextContents(), ['Line 1: Leaf point 1 to Pellet point 2']);
    assert.equal(((await lines()).match(/<line/g) || []).length, 1);
    await p.click('.form >> text=Dashed');
    await p.click('[aria-label="Line colour"] >> [aria-label="Vermilion"]');
    await p.fill('[aria-label="Line thickness"]', '1.5'); await p.press('[aria-label="Line thickness"]', 'Enter');
    await p.click('.form >> text=Both');
    await p.fill('[aria-label="Line word"]', 'moult'); await p.press('[aria-label="Line word"]', 'Enter');
    const l = await lines();
    assert.ok(/<line[^>]*stroke="#d55e00" stroke-width="1.5" stroke-dasharray="7.5 4.5"/.test(l), 'dashes long enough to see');
    assert.equal((l.match(/<path[^>]*fill="#d55e00"/g) || []).length, 2, 'an arrow at each end');
    assert.ok(l.includes('>moult<'));
    await p.click('[aria-label="Delete line 1"]');
    assert.equal(await lines(), '');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

const LOOK = JSON.stringify({ tally: 'look', v: 1, name: 'Shared', style: { line: 1.5 }, panel: { groups: { 0: { fill: '#000000' } } } });

test('Looks, storage blocked: an import says the browser would not keep it, never "Added"; nothing throws', { skip }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  try {
    await (await dashFirst(p)).goto(url);
    await p.click('.tbar .lk');
    await p.setInputFiles('.lkmenu input[type=file]', { name: 'Shared.tally-look.json', mimeType: 'application/json', buffer: Buffer.from(LOOK) });
    await p.waitForSelector('.stat');
    assert.match(await p.textContent('.stat'), /This browser would not keep the look/);
    assert.equal(await p.locator('.stat.ok').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Looks: the same file can be imported twice; Delete offers Undo, which brings the look back', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.tbar .lk');
    const file = { name: 'Shared.tally-look.json', mimeType: 'application/json', buffer: Buffer.from(LOOK) };
    await p.setInputFiles('.lkmenu input[type=file]', file);
    await p.waitForSelector('.stat.ok');
    assert.equal(await p.inputValue('.lkmenu input[type=file]'), '', 'the file box is emptied, so the same file can be picked again');
    await p.setInputFiles('.lkmenu input[type=file]', file);
    await p.waitForFunction(() => /Added the look Shared/.test((document.querySelector('.stat.ok') || {}).textContent || ''));
    await p.click('[aria-label="Delete Shared"]');
    assert.equal(await p.locator('.lkmenu .lkname').count(), 0);
    await p.click('.lkmenu >> text=Undo');
    assert.deepEqual(await p.locator('.lkmenu .lkname').allTextContents(), ['Shared']);
    assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem('tally.figures.looks')))[0].style.line, 1.5);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('every tab name is whole at 1366 x 689 and 1280 x 641', { skip }, async () => {
  const b = await chromium.launch();
  try {
    for (const [w, h] of [[1366, 689], [1280, 641]]) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      await (await dashFirst(p)).goto(url + '#tab=points');
      const cut = await p.evaluate(() => { const t = document.querySelector('.tfp .tabs'), tb = t.getBoundingClientRect(); return [...t.children].filter(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > tb.right + 0.5).map(x => x.textContent); });
      assert.deepEqual(cut, [], `${w} x ${h}`);
      await p.close();
    }
  } finally { await b.close(); }
});

test('Fill and Outline: the See-through (%) box is inside the menu, not cut off', { skip }, async () => {
  const { b, p } = await open('#tab=points');
  try {
    const card = await p.locator('.card').boundingBox();
    assert.equal(await p.locator('.form >> text="See-through (%)"').count(), 1, 'one column header over both boxes');
    const head = await p.locator('.form >> text="See-through (%)"').boundingBox(), fill = await p.locator('[aria-label="Fill see-through (%)"]').boundingBox();
    assert.ok(head.y < fill.y && head.x + head.width > fill.x, 'the header stands over the boxes');
    for (const k of ['Fill see-through (%)', 'Outline see-through (%)']) { const bb = await p.locator(`[aria-label="${k}"]`).boundingBox(); assert.ok(bb.x + bb.width <= card.x + card.width - 4, k); }
  } finally { await b.close(); }
});

test('Looks: the Undo line of a deleted look goes when the Looks button closes the menu, and when a look is used', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(l => localStorage.setItem('tally.figures.looks', JSON.stringify([Object.assign({}, l, { name: 'One' }), Object.assign({}, l, { name: 'Two' })])), JSON.parse(LOOK));
    await p.click('.tbar .lk');
    await p.click('[aria-label="Delete One"]');
    assert.equal(await p.locator('.lkrow.gone').count(), 1);
    await p.click('.tbar .lk'); await p.click('.tbar .lk');
    assert.equal(await p.locator('.lkrow.gone').count(), 0, 'closed with the Looks button');
    await p.click('[aria-label="Delete Two"]');
    await p.evaluate(l => localStorage.setItem('tally.figures.looks', JSON.stringify([Object.assign({}, l, { name: 'Three' })])), JSON.parse(LOOK));
    await p.click('.tbar .lk'); await p.click('.tbar .lk');
    await p.click('[aria-label="Delete Three"]');
    await p.evaluate(l => localStorage.setItem('tally.figures.looks', JSON.stringify([Object.assign({}, l, { name: 'Four' })])), JSON.parse(LOOK));
    await p.click('.tbar .lk'); await p.click('.tbar .lk');
    assert.equal(await p.locator('.lkrow.gone').count(), 0);
    await p.click('[aria-label="Delete Four"]');
    await p.evaluate(l => localStorage.setItem('tally.figures.looks', JSON.stringify([Object.assign({}, l, { name: 'Five' })])), JSON.parse(LOOK));
    await p.evaluate(() => window.figurePage.api.render());
    await p.click('.lkmenu >> text=Five');
    await p.click('.tbar .lk');
    assert.equal(await p.locator('.lkrow.gone').count(), 0, 'gone once a look is used');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
