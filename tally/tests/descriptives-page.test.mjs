// Descriptives in the built page (Tally.html), Chromium at 1366 x 768: paste two groups, Descriptives > Summary table, the pane shows
// the table by group (numbers checked against SciPy in tests/descriptives/refs.json), the options add rows, the Result page shows the
// same table, the Figures page switches through all six kinds and saves SVG and PNG, and the Report's Copy and Word (.docx) hold the
// Methods, Results and Table 1. A test picked afterwards takes the pages back. Screenshots: docs/jobs/descriptives-2026-12-08/shots/.
// Run from tally/: node build.mjs && node --test tests/descriptives-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'descriptives-2026-12-08', 'shots');
const { chromium } = createRequire(import.meta.url)('playwright');
const refs = JSON.parse(fs.readFileSync(path.join(here, 'descriptives', 'refs.json'), 'utf8'));
const C = refs.groups.Control, T = refs.groups.Treated;
const WIDE = ['Control\tTreated', ...C.map((c, i) => `${c}\t${T[i]}`)].join('\n');
const sp = s => String(s).replace(/ /g, ' ');
const shot = (p, name) => (process.env.DESC_SHOTS === '1' ? p.screenshot({ path: path.join(SHOTS, name) }) : null);

test('paste two groups, Descriptives: pane, Result page, six figures, Report Copy and Word', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await (await dashFirst(p)).goto(PAGE);
    await p.getByRole('button', { name: 'New Analysis' }).click();
    await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await p.click('.tq-fam[data-fam="desc"]');
    await p.getByRole('menuitem', { name: 'Summary table', exact: true }).click();
    await p.waitForSelector('#qpane .ds-table');
    await shot(p, '1-pane.png');
    const cells = sel => p.evaluate(s => [...document.querySelectorAll(s + ' .ds-table tr')].map(r => [...r.cells].map(c => c.textContent)), sel);
    const row = (rs, l) => rs.find(r => r[0] === l);
    let rs = await cells('#qpane');
    assert.deepEqual(rs[0], ['', 'Control', 'Treated'], 'the pane: the groups (the pooled column is on the Result page and in the report)');
    assert.deepEqual(row(rs, 'n'), ['n', '10', '10']);
    const m = refs.each.Control, t = refs.each.Treated;
    assert.deepEqual(row(rs, 'Mean (SD)').slice(1, 3), [`${m.mean.toFixed(2)} (${m.sd.toFixed(2)})`, `${t.mean.toFixed(2)} (${t.sd.toFixed(2)})`]);
    assert.deepEqual(row(rs, '95% CI of the mean').slice(1, 3), [`${m.ci[0].toFixed(2)} to ${m.ci[1].toFixed(2)}`, `${t.ci[0].toFixed(2)} to ${t.ci[1].toFixed(2)}`]);
    assert.equal(row(rs, 'Shapiro-Wilk'), undefined, 'off by default');
    /* the options: geometric mean, shape and Shapiro-Wilk add their rows */
    for (const k of ['geo', 'shape', 'sw', 'medianci']) { await p.check(`#qpane [data-opt="${k}"]`); await p.waitForFunction(k2 => document.querySelector(`#qpane [data-opt="${k2}"]`) && document.querySelector(`#qpane [data-opt="${k2}"]`).checked, k); }
    await p.waitForFunction(() => [...document.querySelectorAll('#qpane .ds-table th')].some(x => x.textContent === 'Shapiro-Wilk'));
    rs = await cells('#qpane');
    assert.deepEqual(row(rs, 'Geometric mean (geometric SD)').slice(1, 3), [`${m.geomean.toFixed(2)} (${m.gsd.toFixed(2)})`, `${t.geomean.toFixed(2)} (${t.gsd.toFixed(2)})`]);
    assert.deepEqual(row(rs, '95% CI of the geometric mean').slice(1, 2), [`${m.geoCI[0].toFixed(2)} to ${m.geoCI[1].toFixed(2)}`]);
    assert.deepEqual(row(rs, 'Skewness').slice(1, 3), [m.skewness.toFixed(2), t.skewness.toFixed(2)]);
    assert.deepEqual(row(rs, 'Excess kurtosis').slice(1, 3), [m.kurtosis.toFixed(2), t.kurtosis.toFixed(2)]);
    assert.deepEqual(row(rs, '95% CI of the median').slice(1, 3), [`${m.medianCI[0].toFixed(1)} to ${m.medianCI[1].toFixed(1)}`, `${t.medianCI[0].toFixed(1)} to ${t.medianCI[1].toFixed(1)}`]);
    assert.deepEqual(row(rs, 'Shapiro-Wilk').slice(1, 3).map(sp), [`W = ${m.swW.toFixed(3)}, P = ${m.swP.toPrecision(2)}`, `W = ${t.swW.toFixed(3)}, P = ${t.swP.toPrecision(2)}`]);
    await shot(p, '1b-pane-options.png');
    /* Copy table: the table as tab-separated text */
    const copied = await p.evaluate(async () => { let got = ''; const old = window.TallyApp.copy; window.TallyApp.copy = x => { got = x; }; document.querySelector('#qpane .ds-copy').click(); window.TallyApp.copy = old; return got; });
    assert.match(copied, /\tControl\tTreated\tAll\n/); assert.match(copied, /Mean \(SD\)\t4\.96 \(0\.70\)\t7\.10 \(1\.01\)/);

    /* the Result page: the same table, no dead end */
    await p.click('#qpane [data-go="result"]');
    await p.waitForSelector('#result .ds-table');
    const res = await cells('#result');
    assert.deepEqual(res.map(r => r.slice(0, 3)), rs, 'the same numbers as the pane');
    assert.deepEqual(row(res, 'n'), ['n', '10', '10', '20']);
    assert.doesNotMatch(await p.evaluate(() => document.getElementById('result').innerText), /cannot do that yet/);
    await shot(p, '2-result.png');

    /* the Figures page: all six kinds, then SVG and PNG */
    await p.evaluate(() => window.TallyShell.go('figures'));
    await p.waitForSelector('#figures .ds-fig');
    for (const k of ['dots', 'box', 'violin', 'hist', 'qq', 'ecdf']) {
      await p.click(`#figures [data-fig="${k}"]`);
      await p.waitForSelector(`#figures .ds-fig[data-kind="${k}"] svg`);
      const f = await p.evaluate(() => { const s = document.querySelector('#figures .ds-fig svg'), c = document.querySelector('#figures figcaption'); return { marks: s.querySelectorAll('circle, rect, path, line, polyline').length, cap: c ? c.textContent : '' }; });
      assert.ok(f.marks > 10, k + ' draws its marks'); assert.match(f.cap, /^Measurement, by group: /, k + ' legend');
      await shot(p, `3-fig-${k}.png`);
    }
    for (const kind of ['svg', 'png']) {
      const [dl] = await Promise.all([p.waitForEvent('download'), p.click(`#figures [data-save="${kind}"]`)]);
      const bytes = fs.readFileSync(await dl.path());
      if (kind === 'svg') assert.match(bytes.toString('utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[\s\S]*<\/svg>$/);
      else assert.deepEqual([...bytes.subarray(1, 4)], [0x50, 0x4e, 0x47]);
      assert.match(dl.suggestedFilename(), new RegExp(`\\.${kind}$`));
    }

    /* the Report: Methods, Results and Table 1; Copy and Word */
    await p.evaluate(() => window.TallyShell.go('report'));
    await p.waitForSelector('#report .ds-methods');
    await shot(p, '4-report.png');
    const rep = await p.evaluate(async () => { let got = ''; const old = window.TallyApp.copy; window.TallyApp.copy = x => { got = x; }; document.querySelector('#report [data-act="copy"]').click(); window.TallyApp.copy = old; return got; });
    assert.match(rep, /\nMethods\nValues are summarised for each group as the mean \(SD\)/);
    assert.match(rep, /Control \(n = 10\): mean 4\.96 \(SD 0\.70\)/);
    assert.match(rep, /Shapiro-Wilk: P = 0\.97 for Control and P = 0\.59 for Treated\./);
    assert.match(rep, /does not show that the values come from a normal distribution/);
    assert.match(rep, /Table 1\. Measurement, by group\./);
    assert.doesNotMatch(rep, /±|\bsignifican/i);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#report [data-act="word"]')]);
    const docx = fs.readFileSync(await dl.path());
    assert.deepEqual([...docx.subarray(0, 2)], [0x50, 0x4b], 'a ZIP file');
    const xml = docx.toString('latin1');
    assert.ok(xml.includes('word/document.xml') && xml.includes('Table 1. Measurement, by group.') && xml.includes('4.96 (0.70)') && xml.includes('word/media/'), 'Methods, Table 1 and the figure in the Word file');
    assert.match(dl.suggestedFilename(), /\.docx$/);

    /* a test picked in the bar takes the pages back */
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.click('.tq-fam[data-fam="two"]'); await p.getByRole('menuitem', { name: "Welch's t-test", exact: true }).click();
    await p.waitForSelector('#qpane .qp-stat', { timeout: 20000 });
    await p.evaluate(() => window.TallyShell.go('result'));
    await p.waitForFunction(() => !document.querySelector('#result .ds-table') && /Welch/.test(document.getElementById('result').innerText));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
