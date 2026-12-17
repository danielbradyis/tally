// A typed "Something else" answer must leave Next clickable: the suggestion list under the text box never covers it
// (plan-novice L4g, 10 Dec 2026). Run from tally/ after node build.mjs:  node --test tests/qflow-typed-next.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, answer } from './plan-novice-walk-lib.mjs';
import { autoAct } from './question-flow-walk.mjs';

test('typing a Something else answer: the suggestion list does not cover Next', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b, 'flies');
    let checked = 0;
    for (let step = 0; step < 120 && !checked; step++) {
      const id = await p.evaluate(() => document.querySelector('#note').dataset.id);
      if (id === 'end') break;
      if (await p.$('#main [data-opt=other][data-opt]')) {
        await p.click('#main [data-opt=other]');
        const box = await p.$('#main [data-typein=other]');
        if (box) {
          // suggestions start from two letters: one letter shows none; type two-letter starts until the list shows
          await p.fill('#main [data-typein=other]', 'A'); await p.dispatchEvent('#main [data-typein=other]', 'input');
          assert.equal(await p.$('#main .lsug:not([hidden]) li'), null, 'one letter: no suggestions, screen ' + id);
          for (const t of ['Ch', 'Co', 'Di', 'Fo', 'Le', 'Ma', 'Sa', 'Su', 'Wa', 'Ye', 'Fl', 'Mo', 'Ma']) {
            await p.fill('#main [data-typein=other]', t); await p.dispatchEvent('#main [data-typein=other]', 'input');
            if (await p.$('#main .lsug:not([hidden]) li')) break;
          }
          assert.ok(await p.$('#main .lsug:not([hidden]) li'), 'the suggestion list is visible, screen ' + id);
          const covered = await p.evaluate(() => { const n = document.querySelector('#main [data-act=next]'); if (!n) return 'no next'; const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && (e === n || n.contains(e)) ? '' : 'covered by ' + (e ? e.tagName + '.' + e.className : 'nothing'); });
          assert.equal(covered, '', 'screen ' + id);
          await p.click('#main [data-act=next]', { timeout: 3000 });
          checked++; break;
        }
      }
      const how = await answer(p, id, {});
      if (!how) { const a = await autoAct(p, id); if (a.fill) for (const [s, v] of Object.entries(a.fill)) { await p.fill(s, String(v)); await p.dispatchEvent(s, 'input'); } if (a.tap) await p.click(a.tap); }
      await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
      await p.waitForSelector('#main [data-act=next]:not([disabled]), #main [data-act=skip]', { timeout: 800 }).catch(() => {});
      const n = await p.$('#main [data-act=next]:not([disabled])');
      if (n) await n.click(); else if (await p.$('#main [data-act=skip]')) await p.click('#main [data-act=skip]');
    }
    assert.ok(checked, 'a screen with a typed Something else answer was reached');
  } finally { await b.close(); }
});
