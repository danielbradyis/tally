// Calendar dates in the hand-over are counted in whole days whatever the computer's time zone (job survival extras, 5 Dec 2026; science
// check: Date.parse reads a date-time without a zone as local time, so 25 Mar to 1 Apr 2026 in Europe/London was 6.958 days). The
// catslope reader is run here in three zones (the parent process re-runs this file with TZ set), dates either side of the European
// (29 Mar 2026) and United States (8 Mar 2026) clock changes, written as plain dates, as dates with a time, and as "25 Mar 2026".
// Also: the same subject code in two groups is two clusters (the engine reads clusters by label within the data it is given, and the
// hand-over passes the code as typed, so "s1" in A and "s1" in B is refused by the engine as one subject in two groups, never merged silently).
// Run from tally/: node --test tests/handover-dates.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const H = require(path.join(here, '..', 'source', 'web', 'handover.js'));
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const L = roles => ({ sheet: { layout: 'long', together: false }, cols: roles.map(r => (typeof r === 'string' ? { role: r } : r)) });
const ROLES = ['id', 'given', 'date', { role: 'measure', sort: 'category' }];

/* six subjects in two groups, each read on 4 dates a week apart, the dates written as `fmt` gives them */
function sheet(dates) {
  const id = [], g = [], d = [], y = [], cats = ['k1', 'k2', 'k3'];
  for (let s = 0; s < 6; s++) dates.forEach((dt, j) => { id.push('s' + (s + 1)); g.push(s < 3 ? 'A' : 'B'); d.push(dt); y.push(cats[(s + j) % 3]); });
  return C({ Mouse: id, Group: g, Day: d, Coat: y });
}
const FORMS = {
  plain: ['2026-03-01', '2026-03-08', '2026-03-25', '2026-04-01'],
  timed: ['2026-03-01T09:00', '2026-03-08T09:00', '2026-03-25T09:00', '2026-04-01T09:00'],
  words: ['1 Mar 2026', '8 Mar 2026', '25 Mar 2026', '1 Apr 2026'],
};
const WANT = [0, 7, 24, 31];

if (process.env.HANDOVER_DATES_CHILD) {
  const out = {};
  for (const [k, ds] of Object.entries(FORMS)) {
    const b = H.build({ cols: sheet(ds), labels: L(ROLES), chosen: { id: 'catslope', slope: true }, options: {} });
    out[k] = b.ok ? [...new Set(b.input.time)].sort((a, c) => a - c) : b.reason;
  }
  process.stdout.write(JSON.stringify(out));
} else {
  for (const tz of ['UTC', 'Europe/London', 'America/New_York']) {
    test(`calendar dates are whole days apart across a clock change (TZ=${tz})`, () => {
      const got = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ: tz, HANDOVER_DATES_CHILD: '1' } }).toString());
      for (const k of Object.keys(FORMS)) assert.deepEqual(got[k], WANT, `${k} in ${tz}`);
    });
  }
  test('a subject code given in two groups is passed as typed, so the engine refuses it as one subject in two groups', async () => {
    const cols = sheet(FORMS.plain); cols[0].cells = cols[0].cells.map((v, i) => (cols[1].cells[i] === 'B' ? 's' + (Number(v.slice(1)) - 3) : v));   // s1 to s3 in both groups
    const b = H.build({ cols, labels: L(ROLES), chosen: { id: 'catslope', slope: true }, options: {} });
    assert.equal(b.ok, true); assert.equal(new Set(b.input.subject).size, 3);
    const { load } = await import('../engine/results/index.mjs'), A = await load();
    assert.equal(A.catslope(b.input, b.options).reason, 'subject_in_two_groups');
  });
}
