/* The Zenodo witness (NOTES.md, "Seal verification, independent check and Zenodo witness specification", Part 3:
   V11 to V15, lines Z1 to Z5): one test per requirement as the specification states it, plus untrusted answers
   (malformed, oversized, wrong types, bad dates), with the network blocked throughout. The Zenodo answers are made
   here in the shape of Zenodo's public records API (zenodo.org refused this container: 403); the DataCite answer for
   10.5281/zenodo.7347925 is saved from api.datacite.org (19 November 2026). MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as Z from '../zenodo.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const WORDS = JSON.parse(readFileSync(here('../words.json'), 'utf8'));
const tr = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING{' + n + '}')));
const rv = n => new Uint8Array(readFileSync(here('./fixtures/revocation/' + n)));
const RECORD = JSON.parse(readFileSync(here('./fixtures/revocation/record.json'), 'utf8'));
const DATACITE_7347925 = readFileSync(here('./fixtures/zenodo/datacite-7347925.json'), 'utf8');
const ROOT = rv('root.der');
const STAMP = Date.parse('2026-11-18T21:14:02Z');   /* the fixture token's time */
const NOW = Date.parse('2027-03-01T10:00:00Z');
const RID = '1234567', DOI = '10.5281/zenodo.' + RID;

/* the network is blocked for every test in this file: any call fails the test at the end */
const calls = [];
const saved = {};
before(() => {
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket']) { saved[k] = globalThis[k]; globalThis[k] = function () { calls.push(k); throw new Error('network blocked in this test'); }; }
});
after(() => { Object.assign(globalThis, saved); assert.deepEqual(calls, [], 'no network call'); });

let FX;
async function fx() {
  if (FX) return FX;
  const stamped = R.fileText(await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT] }));
  const local = R.fileText(await R.sealFile(RECORD));
  const id = R.parseFileText(stamped).id;
  const sha = await Z.sealSha256Of(stamped), localSha = await Z.sealSha256Of(local);
  const note = await Z.depositNote({ seal: id, sealedFile: stamped, doi: DOI, nowMs: NOW });
  const localNote = await Z.depositNote({ seal: id, sealedFile: local, doi: DOI, nowMs: NOW });
  FX = { stamped, local, id, sha, localSha, note, localNote, name: id + '.tally-seal.json' };
  return FX;
}
const enc = s => new TextEncoder().encode(s);
const json = (obj, status = 200, url) => ({ status, url, text: typeof obj === 'string' ? obj : JSON.stringify(obj) });
const zRec = (f, o = {}) => ({
  id: o.id ?? Number(RID), doi: o.doi ?? DOI, recid: RID, created: o.created ?? '2026-12-01T09:00:00.123456+00:00', updated: o.updated ?? '2026-12-01T09:00:05.000000+00:00',
  metadata: { title: 'Tally sealed record ' + f.id, description: o.description ?? ('<p>Sealed with Tally. SHA-256 of the sealed file: ' + (o.sha ?? f.sha) + '.</p>'),
    publication_date: o.pd ?? '2026-12-01', access_right: o.access ?? 'open', license: { id: 'cc-by-4.0' } },
  files: o.files ?? [{ id: 'a', key: f.name, size: enc(f.stamped).length, checksum: 'md5:00', links: { self: 'https://evil.example/x' } }],
});
const zFiles = (f, o = {}) => ({ enabled: true, entries: [{ key: f.name, created: o.fc ?? '2026-12-01T09:00:01.000000+00:00', updated: o.fu ?? '2026-12-01T09:00:02.000000+00:00', size: 1, links: { content: 'https://evil.example/y' } }] });
const dcRec = (o = {}) => ({ data: { id: DOI, type: 'dois', attributes: { doi: o.doi ?? DOI, url: o.url ?? 'https://zenodo.org/records/' + RID, registered: o.registered ?? '2026-12-01T09:00:10.000Z', created: '2026-12-01T09:00:09.000Z' } } });
const ZU = 'https://zenodo.org/api/records/' + RID, DU = 'https://api.datacite.org/dois/' + DOI;
/* a full set of answers: everything passes for the stamped file */
const answers = (f, o = {}) => ({
  record: o.record ?? json(zRec(f, o), 200, ZU),
  files: o.filesA ?? json(zFiles(f, o), 200, ZU + '/files'),
  file: o.file ?? { status: 200, url: ZU + '/files/' + encodeURIComponent(f.name) + '/content', bytes: enc(o.deposited ?? f.stamped) },
  datacite: o.datacite ?? json(dcRec(o), 200, DU),
});
const run = async (o = {}, input = {}) => {
  const f = await fx();
  const r = await Z.readDepositNote(f.note, f.stamped, f.id);
  return Z.zenodoLines({ note: r.note, sealedFile: f.stamped, stamped: true, line7: 'passed', stampMs: STAMP, nowMs: NOW, answers: answers(f, o), ...input }, tr);
};
const st = r => r.lines.map(l => l.status);
const line = (r, id) => r.lines.find(l => l.id === id);
const word = (k, v = {}) => tr(k, v);

test('V11: the offer and its words; no network request at any step of V12', async () => {
  const f = await fx();
  const s = Z.depositSteps({ id: f.id, date: '2026-11-18', sealSha256: f.sha, sha256: 'ab'.repeat(32), version: 2 }, tr);
  assert.equal(s.offer.button, 'Deposit on Zenodo (optional)');
  assert.equal(s.offer.text, 'Zenodo is a free public archive run by CERN. A deposit there gives your seal a second, public date that Tally does not control. You use your own Zenodo account; Tally sends nothing to Zenodo.');
  assert.ok(!JSON.stringify(s).includes('MISSING'));
  /* every V12 and V13 step ran above and in fx() with the network blocked; after() asserts no call was made */
  assert.deepEqual(calls, []);
});

test('V12: the steps, the Copy buttons, the data tick (off), the link, and the DOI box', async () => {
  const f = await fx();
  const s = Z.depositSteps({ id: f.id, date: '2026-11-18', sealSha256: f.sha, sha256: 'cd'.repeat(32), version: 3 }, tr);
  assert.deepEqual(s.steps.map(x => x.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(s.steps[0].text, 'Save the files to deposit.');
  assert.equal(s.dataTick.checked, false);
  assert.equal(s.dataTick.warning, 'Your data will be public unless you choose restricted access on Zenodo.');
  assert.equal(s.steps[1].link, 'https://zenodo.org/uploads/new');
  assert.equal(s.steps[2].text, 'Upload the files you saved one by one (do not zip the folder).');
  assert.equal(s.title, 'Tally sealed record ' + f.id);
  assert.equal(s.description, 'Sealed with Tally on 2026-11-18. SHA-256 of the sealed file: ' + f.sha + '. Record fingerprint (SHA-256): ' + 'cd'.repeat(32) + '. To check: open the sealed file in Tally, or follow CHECK.txt.');
  assert.deepEqual(s.steps[3].copy.map(c => [c.button, c.value]), [['Copy', s.title], ['Copy', s.description]]);
  assert.deepEqual(s.steps[4].extra, [word('seal.zenodo.step.5.open'), word('seal.zenodo.step.5.restricted')]);
  assert.ok(s.steps[5].text.includes('licence (open files only): Creative Commons Attribution 4.0. Then press Publish.'));
  assert.ok(s.steps[6].text.includes('not the one for all versions'));
  assert.deepEqual(s.notices, [word('seal.zenodo.notice.name'), word('seal.zenodo.notice.30days'), 'Never deposit your key withdrawal note.']);
  /* the DOI box: two forms accepted, others refused */
  assert.deepEqual(Z.parseDoi('10.5281/zenodo.1234567'), { doi: '10.5281/zenodo.1234567', recordId: '1234567' });
  assert.deepEqual(Z.parseDoi('https://doi.org/10.5281/zenodo.1234567'), { doi: '10.5281/zenodo.1234567', recordId: '1234567' });
  for (const bad of ['10.5281/zenodo.', '10.1234/zenodo.123', '10.5281/zenodo.12 34', '10.5281/zenodo.0123', '10.5281/zenodo.123<script>', '<script>alert(1)</script>',
    'http://doi.org/10.5281/zenodo.1', 'https://doi.org/10.5281/zenodo.1?x', '10.5281/ZENODO.1', '10.5281/zenodo.1١', '', null, 7, '10.5281/zenodo.' + '9'.repeat(13)]) assert.equal(Z.parseDoi(bad), null, String(bad));
});

test('V13: the note round-trips byte for byte; repeated, unknown or bad fields and another file\'s note are refused, with no N4 button', async () => {
  const f = await fx();
  const n = JSON.parse(f.note);
  assert.deepEqual(Object.keys(n), Z.NOTE_FIELDS);
  assert.deepEqual(n, { format: 'tally-zenodo-deposit', version: 1, seal: f.id, sealSha256: f.sha, doi: DOI, recordId: RID, recorded: '2027-03-01T10:00:00Z' });
  const r = await Z.readDepositNote(f.note, f.stamped, f.id);
  assert.equal(r.ok, true);
  assert.equal(await Z.depositNote({ seal: r.note.seal, sealedFile: f.stamped, doi: r.note.doi, nowMs: Date.parse(r.note.recorded) }), f.note);
  assert.equal(R.parseFileText(f.stamped).id, f.id);   /* the sealed file is not touched: the note lives beside it */
  const bad = [
    f.note.replace('"doi"', '"doi": "' + DOI + '",\n  "doi"'),                        /* repeated field */
    f.note.replace('"format"', '"extra": 1,\n  "format"'),                            /* unknown field */
    f.note.replace(DOI, '10.1234/zenodo.' + RID), f.note.replace('"recordId": "' + RID, '"recordId": "7654321"'),
    f.note.replace(f.sha, f.localSha),                                                /* sealSha256 of another file */
    f.note.replace(/  /g, '   '), f.note.replace('"version": 1', '"version": 2'), f.note.replace('2027-03-01T10:00:00Z', '2027-02-30T10:00:00Z'),
    '{', '[]', 'x'.repeat(5000), null];
  for (const b of bad) assert.equal((await Z.readDepositNote(b, f.stamped, f.id)).ok, false, String(b).slice(0, 80));
  assert.equal((await Z.readDepositNote(f.note, f.local, f.id)).ok, false);           /* not this file's bytes */
  assert.equal((await Z.readDepositNote(f.note, f.stamped, 'TLY-20261118-0002-AAAAA')).ok, false);
  /* in the check lines: one N4 per note, a refused one with its words and no button */
  const lines = await D.checkLines(f.stamped, { roots: [ROOT], zenodo: [{ note: f.note }, { note: bad[4] }, { note: f.note }] }, tr);
  const n4 = lines.notChecked.items.filter(i => i.id === 'N4');
  assert.deepEqual(n4.map(i => [i.text, i.button, i.action, i.note]), [
    [word('seal.verify.n4.deposit', { doi: DOI }), 'Check online', 'zenodo', 0],
    ['This Zenodo note does not belong to this sealed file.', null, null, 1],
    [word('seal.verify.n4.deposit', { doi: DOI }), 'Check online', 'zenodo', 2]]);
  assert.deepEqual(lines.zenodo, []);
  /* planted notes do not move the V3 headline: the not-checked figure counts N4 once */
  const one = await D.checkLines(f.stamped, { roots: [ROOT], zenodo: [{ note: f.note }] }, tr);
  assert.equal(lines.headline.text, one.headline.text);
  assert.equal(one.headline.text, (await D.checkLines(f.stamped, { roots: [ROOT] }, tr)).headline.text);
});

test('V14: the plan asks only for the record and the DOI; the file is planned from the record number, open files only, at most 16 MB', async () => {
  const f = await fx();
  const note = (await Z.readDepositNote(f.note, f.stamped, f.id)).note;
  const p = Z.zenodoPlan(note, tr);
  assert.equal(p.prompt, 'Tally will ask zenodo.org for public record ' + RID + ' and api.datacite.org for DOI ' + DOI + '. Nothing about your record is sent; both see your computer\'s address. Continue?');
  assert.deepEqual(p.requests.map(r => [r.method, r.url, r.body]), [['GET', ZU, null], ['GET', DU, null]]);
  const fp = Z.zenodoFilePlan(note, json(zRec(f), 200, ZU));
  assert.deepEqual(fp.map(r => r.url), [ZU + '/files', ZU + '/files/' + encodeURIComponent(f.name) + '/content']);   /* not the links in the answer */
  assert.equal(fp[1].maxBytes, 16 * 1024 * 1024);
  assert.deepEqual(Z.zenodoFilePlan(note, json(zRec(f, { access: 'restricted' }), 200, ZU)), []);
  assert.deepEqual(Z.zenodoFilePlan(note, json(zRec(f, { files: [{ key: f.name, size: 16 * 1024 * 1024 + 1 }] }), 200, ZU)), []);   /* over 16 MB: never downloaded */
  assert.deepEqual(Z.zenodoFilePlan(note, json(zRec(f), 200, 'https://evil.example/api/records/' + RID)), []);
  for (const r of [...p.requests, ...fp]) assert.ok([Z.ZENODO_HOST, Z.DATACITE_HOST].includes(new URL(r.url).hostname));
});

test('Z1: exists (created quoted) / no record / deleted (tombstone) / different DOI / not reachable', async () => {
  const f = await fx();
  const ok = await run();
  assert.deepEqual(st(ok), ['passed', 'passed', 'passed', 'passed', 'passed']);
  assert.equal(line(ok, 'Z1').text, 'Zenodo record ' + DOI + ' exists; Zenodo\'s clock dated it 2026-12-01 09:00:00 UTC.');
  assert.equal(ok.headline.text, 'Zenodo deposit ' + DOI + ': all 5 checks passed.');
  assert.equal(line(await run({ record: json({ status: 404, message: 'not found' }, 404, ZU) }), 'Z1').text, word('seal.zenodo.z1.failed.missing', { doi: DOI }));
  const gone = await run({ record: json({ status: 410, message: 'The record has been deleted.' }, 410, ZU) });
  assert.equal(line(gone, 'Z1').text, 'The deposit named in the note beside this file: Zenodo record ' + DOI + ' was deleted.');
  assert.deepEqual(st(gone).slice(1, 4), ['notChecked', 'notChecked', 'notChecked']);
  assert.equal(line(gone, 'Z2').text, 'Not checked, because check Z1 failed.');
  const other = await run({ doi: '10.5281/zenodo.7654321' });
  assert.equal(line(other, 'Z1').status, 'failed');
  assert.equal(line(other, 'Z1').text, word('seal.zenodo.z1.failed.otherDoi', { recordId: RID }));
  assert.equal(line(await run({ id: 7654321 }), 'Z1').status, 'failed');
  for (const rec of [{ error: true }, json('x', 503, ZU), {}]) {
    const r = await run({ record: rec });
    assert.equal(line(r, 'Z1').text, 'Could not reach zenodo.org: not checked.');
    assert.equal(line(r, 'Z3').text, 'Not checked, because check Z1 was not checked.');
  }
  void f;
});

test('Z2: same bytes (file date) / a different sealed file / restricted, not compared; a redirect away is refused', async () => {
  const f = await fx();
  const ok = await run({ fu: '2026-12-02T08:00:00.000000+00:00' });
  assert.equal(line(ok, 'Z2').text, 'The deposited sealed file is this file, byte for byte, as of 2026-12-02 08:00:00 UTC.');
  const diff = await run({ deposited: f.local });
  assert.equal(line(diff, 'Z2').text, 'The deposit named in the note beside this file holds a different sealed file.');
  assert.equal(diff.headline.text, 'Zenodo deposit ' + DOI + ': 1 of 5 checks failed.');
  assert.equal(diff.headline.detail, line(diff, 'Z2').text);
  assert.equal(line(diff, 'Z3').status, 'passed');   /* a failed Z2 is a failed line even when Z3 passes */
  const restricted = await run({ access: 'restricted', file: { error: true }, filesA: { error: true } });
  assert.equal(line(restricted, 'Z2').text, 'The files are restricted, so they were not compared.');
  assert.equal(restricted.headline.text, 'Zenodo deposit ' + DOI + ': 4 of 5 checks passed; 1 could not be checked.');
  const away = await run({ file: { status: 200, url: 'https://cdn.example/x', bytes: enc(f.stamped) } });
  assert.equal(line(away, 'Z2').text, word('seal.zenodo.z2.notChecked.redirect'));
  const big = await run({ files: [{ key: f.name, size: 16 * 1024 * 1024 + 1 }] });
  assert.equal(line(big, 'Z2').text, word('seal.zenodo.z2.notChecked.tooLarge'));
  assert.equal(line(await run({ files: [] }), 'Z2').text, word('seal.zenodo.z2.failed.noFile', { name: f.name }));
});

test('Z3: the description gives the SHA-256 (as of updated) / gives another fingerprint (the mismatch line) / with Z1', async () => {
  const f = await fx();
  const edited = await run({ updated: '2027-01-15T12:00:00.000000+00:00', access: 'restricted' });
  assert.equal(line(edited, 'Z3').text, 'The record\'s description gives this sealed file\'s SHA-256, as of 2027-01-15 12:00:00 UTC.');
  assert.equal(line(edited, 'Z4').text, 'Zenodo\'s date (2027-01-15 12:00:00 UTC) is after the timestamp, as it should be.');   /* updated, not created */
  const mism = await run({ sha: f.localSha });
  assert.equal(line(mism, 'Z3').text, 'The description of the deposit named in the note beside this file does not give this sealed file\'s SHA-256.');
  assert.equal(line(await run({ description: 'x' + f.sha + '0' }), 'Z3').status, 'failed');   /* inside a longer hex word */
  assert.equal(line(await run({ description: '<p>' + f.sha.toUpperCase() + '</p>' }), 'Z3').status, 'passed');
});

test('Z4: after the timestamp / before it / no outside timestamp; the typed publication date is never used', async () => {
  const f = await fx();
  const early = await run({ created: '2026-11-18T20:00:00+00:00', updated: '2026-11-18T20:00:00+00:00', fc: '2026-11-18T20:00:00Z', fu: '2026-11-18T20:00:00Z' });
  assert.equal(line(early, 'Z4').text, 'Zenodo\'s date is before the timestamp, so this deposit cannot hold this sealed file.');
  const pd = await run({ pd: '2019-05-01' });
  assert.equal(line(pd, 'Z4').status, 'passed');
  assert.ok(pd.extras.includes('The publication date typed on Zenodo (2019-05-01) is not used.'));
  assert.ok(!(await run()).extras.some(x => x.includes('publication date')));
  const r = await Z.readDepositNote(f.localNote, f.local, f.id);
  const loc = await Z.zenodoLines({ note: r.note, sealedFile: f.local, stamped: false, line7: 'notChecked', stampMs: NaN, nowMs: NOW, answers: answers(f, { sha: f.localSha, deposited: f.local }) }, tr);
  assert.equal(line(loc, 'Z4').text, 'This seal has no outside timestamp to compare with.');
  assert.equal(line(await run({}, { line7: 'failed' }), 'Z4').text, 'Not checked, because check 7 failed.');
  const both = await run({ deposited: f.local, sha: f.localSha });
  assert.equal(line(both, 'Z4').text, 'Not checked, because check Z2 failed.');   /* both failed, files open: names Z2 */
  const bothR = await run({ access: 'restricted', sha: f.localSha });
  assert.equal(line(bothR, 'Z4').text, 'Not checked, because check Z3 failed.');
  /* fewer than 30 days: the extra line */
  assert.ok((await run({}, { nowMs: Date.parse('2026-12-10T00:00:00Z') })).extras.includes(word('seal.zenodo.extra.recent')));
  assert.ok(!(await run()).extras.includes(word('seal.zenodo.extra.recent')));
});

test('Z5: DataCite registered / points to another record / not reachable; the real answer for 7347925 is read', async () => {
  const ok = await run();
  assert.equal(line(ok, 'Z5').text, 'DataCite, a second organisation, registered the DOI on 2026-12-01 09:00:10 UTC.');
  assert.equal(line(await run({ url: 'https://zenodo.org/records/7654321' }), 'Z5').text, 'DataCite\'s record for ' + DOI + ' points to a different Zenodo record.');
  assert.equal(line(await run({ url: 'https://zenodo.org.evil.example/records/' + RID }), 'Z5').status, 'failed');
  assert.equal(line(await run({ datacite: { error: true } }), 'Z5').text, 'Could not reach api.datacite.org: not checked.');
  assert.equal(line(await run({ datacite: json({}, 404, DU) }), 'Z5').status, 'failed');
  assert.equal(line(await run({ record: { error: true } }), 'Z5').status, 'passed');   /* depends on nothing */
  /* the real DataCite record (saved): its url is Zenodo's older /record/ form, still read as this record */
  const f = await fx();
  const real = { note: { seal: f.id, sealSha256: f.sha, doi: '10.5281/zenodo.7347925', recordId: '7347925', recorded: '2027-03-01T10:00:00Z' } };
  const r = await Z.zenodoLines({ ...real, sealedFile: f.stamped, stamped: true, line7: 'passed', stampMs: STAMP, nowMs: NOW, answers: { datacite: json(DATACITE_7347925, 200, 'https://api.datacite.org/dois/10.5281/zenodo.7347925') } }, tr);
  assert.equal(line(r, 'Z5').text, 'DataCite, a second organisation, registered the DOI on 2022-11-22 15:42:41 UTC.');
});

test('V14: a failed Zenodo line leaves the V3 headline unchanged and shows its own headline under it', async () => {
  const f = await fx();
  const base = await D.checkLines(f.stamped, { roots: [ROOT] }, tr);
  const online = { nowMs: NOW, answers: answers(f, { deposited: f.local }) };
  const withZ = await D.checkLines(f.stamped, { roots: [ROOT], zenodo: [{ note: f.note, online }] }, tr);
  assert.equal(withZ.headline.text, base.headline.text);
  assert.deepEqual(withZ.lines, base.lines);
  assert.equal(withZ.zenodo.length, 1);
  assert.equal(withZ.zenodo[0].headline.text, 'Zenodo deposit ' + DOI + ': 1 of 5 checks failed.');
  const t = withZ.text.split('\n');
  assert.equal(t[0], base.headline.text);
  assert.equal(t[1], withZ.zenodo[0].headline.text);   /* directly under the V3 headline (ZENODO_HEADLINE_PLACEMENT) */
  assert.equal(t[2], withZ.zenodo[0].headline.detail);
  assert.equal(withZ.zenodoPlacement, Z.ZENODO_HEADLINE_PLACEMENT);
  assert.ok(!withZ.notChecked.items.some(i => i.id === 'N4'));   /* checked: N4 leaves the list */
  assert.ok(withZ.text.includes('Z2. Failed: '));
});

test('V15: the online check sends only GETs with no body or credentials, to the two hosts; step 1 lists the contents per seal kind', async () => {
  const f = await fx();
  const note = (await Z.readDepositNote(f.note, f.stamped, f.id)).note;
  const reqs = [...Z.zenodoPlan(note, tr).requests, ...Z.zenodoFilePlan(note, json(zRec(f), 200, ZU))];
  for (const r of reqs) {
    assert.deepEqual([r.method, r.body, r.credentials], ['GET', null, 'omit']);
    assert.ok(!r.url.includes(f.sha) && !r.url.includes(R.parseFileText(f.stamped).fingerprint.sha256));   /* nothing about the record */
    assert.ok(Object.keys(r).every(k => ['name', 'host', 'url', 'method', 'body', 'credentials', 'maxBytes'].includes(k)));   /* no headers, no cookie, no token */
  }
  const v3 = Z.depositSteps({ version: 3 }, tr).steps[0].extra, v2 = Z.depositSteps({ version: 2 }, tr).steps[0].extra, v1 = Z.depositSteps({ version: 1 }, tr).steps[0].extra;
  assert.deepEqual(v3, ['These files hold your record and the name on your key. They hold your data only if you tick the box.', word('seal.zenodo.contents.installation')]);
  assert.deepEqual(v2, ['These files hold your record. They hold your data only if you tick the box.', 'They also hold this computer\'s installation code, which is the same in all your seals made here, so your deposits can be linked to each other.']);
  assert.deepEqual(v1, v2);
});

test('untrusted answers: malformed, oversized, wrong types and bad dates are refused (not checked), never a pass', async () => {
  const f = await fx();
  const good = zRec(f);
  const variants = [
    '{', '[]', 'null', '"x"', ' '.repeat(Z.MAX_JSON + 1), JSON.stringify(good) + 'x'.repeat(Z.MAX_JSON),
    { ...good, id: { n: 1 } }, { ...good, id: -1 }, { ...good, id: 1.5 }, { ...good, doi: 5 }, { ...good, created: 1700000000 }, { ...good, created: '2026-02-30T00:00:00Z' },
    { ...good, created: '2026-12-01 09:00:00' }, { ...good, created: '2012-12-31T23:59:59Z' }, { ...good, updated: '2031-01-01T00:00:00Z' },
    { ...good, metadata: [] }, { ...good, metadata: { ...good.metadata, description: ['x'] } }, { ...good, files: {} }, { ...good, files: [{ key: 1, size: 1 }] },
    { ...good, files: [{ key: f.name, size: '9' }] }];
  for (const v of variants) {
    const r = await run({ record: json(v, 200, ZU) });
    assert.notEqual(line(r, 'Z1').status, 'passed', JSON.stringify(v).slice(0, 80));
    assert.ok(!r.lines.slice(1, 4).some(l => l.status === 'passed'));
  }
  assert.equal(line(await run({ record: json('{', 200, ZU) }), 'Z1').text, word('seal.zenodo.z1.notChecked.unreadable'));
  /* a prototype key in the answer changes nothing */
  const proto = JSON.stringify(good).replace('{', '{"__proto__":{"open":true,"doi":"' + DOI + '"},');
  assert.equal(line(await run({ record: json(proto, 200, ZU) }), 'Z1').status, 'passed');
  assert.equal(({}).open, undefined);
  /* the file list and DataCite answers, the same */
  for (const v of ['{', { entries: {} }, { entries: [{ key: f.name, created: 'x', updated: 'y' }] }]) assert.equal(line(await run({ filesA: json(v, 200, ZU + '/files') }), 'Z2').status, 'notChecked');
  for (const v of ['{', { data: [] }, { data: { attributes: { doi: DOI, url: 7 } } }, dcRec({ registered: 'yesterday' }), dcRec({ registered: '2040-01-01T00:00:00Z' })])
    assert.equal(line(await run({ datacite: json(v, 200, DU) }), 'Z5').status, 'notChecked', JSON.stringify(v).slice(0, 60));
  /* wrong-typed answers from the caller */
  for (const a of [false, 5, 'x', { status: '200', url: ZU, text: '{}' }, { status: 200, url: 'http://zenodo.org/api/records/' + RID, text: JSON.stringify(good) }, { status: 200, url: 'https://zenodo.org:8443/x', text: JSON.stringify(good) }])
    assert.equal(line(await run({ record: a }), 'Z1').status, 'notChecked');
  assert.equal(line(await run({ file: { status: 200, url: ZU, bytes: 'not bytes' } }), 'Z2').status, 'notChecked');
  await assert.rejects(Z.zenodoLines({ note: { doi: 'x' } }, tr), /readDepositNote/);
  await assert.rejects(Z.zenodoLines({ note: JSON.parse(f.note) }, tr), /nowMs/);
  /* a note given straight to zenodoLines is still checked against the file, and odd fields never reach a pattern */
  const forged = { ...JSON.parse(f.note), sealSha256: f.localSha };
  await assert.rejects(Z.zenodoLines({ note: forged, sealedFile: f.stamped, nowMs: NOW }, tr), /not this sealed file/);
  await assert.rejects(Z.zenodoLines({ note: { ...JSON.parse(f.note), sealSha256: '(a|a)*$' }, sealedFile: f.stamped, nowMs: NOW }, tr), /readDepositNote/);
  await assert.rejects(Z.zenodoLines({ note: { ...JSON.parse(f.note), doi: ' https://doi.org/' + DOI }, sealedFile: f.stamped, nowMs: NOW }, tr), /readDepositNote/);
  assert.deepEqual(Z.zenodoFilePlan({ ...JSON.parse(f.note), seal: undefined }, json(zRec(f), 200, ZU)), []);
  /* checkLines: an online entry without a time is treated as not yet checked, never thrown */
  const noTime = await D.checkLines(f.stamped, { roots: [ROOT], zenodo: [{ note: f.note, online: { answers: {} } }] }, tr);
  assert.equal(noTime.notChecked.items.find(i => i.id === 'N4').action, 'zenodo');
});

test('words are escaped: values before tr(), and markup in the words file after it', async () => {
  const f = await fx();
  const s = Z.depositSteps({ id: '<img src=x onerror=alert(1)>', date: '"&\'', sealSha256: '<b>', sha256: 'x', version: 2 }, tr);
  assert.ok(s.title.includes('&lt;img src=x onerror=alert(1)&gt;') && !s.title.includes('<img'));
  assert.ok(s.description.includes('&quot;&amp;&#39;'));
  const evil = (k, v) => '<script>' + tr(k, v) + '</script>';
  const r = await run({}, {});
  const rEvil = await Z.zenodoLines({ note: (await Z.readDepositNote(f.note, f.stamped, f.id)).note, sealedFile: f.stamped, stamped: true, line7: 'passed', stampMs: STAMP, nowMs: NOW, answers: answers(f) }, evil);
  for (const l of rEvil.lines) assert.ok(!l.text.includes('<') && l.text.startsWith('&lt;script&gt;'));
  assert.ok(!rEvil.headline.text.includes('<'));
  assert.ok(!Z.zenodoPlan(JSON.parse(f.note), evil).prompt.includes('<'));
  assert.ok(!JSON.stringify(r).includes('MISSING'));
});

test('the three open choices are named constants with the spec\'s answers', () => {
  assert.equal(Z.ZENODO_HEADLINE_PLACEMENT, 'under-headline');
  assert.equal(Z.ZENODO_INSTALLATION_CODE_PUBLIC, true);
  assert.equal(Z.ZENODO_DEFAULT_LICENCE, 'cc-by-4.0');
  for (const l of ['cc-by-4.0', 'cc0-1.0']) assert.equal(typeof WORDS['seal.zenodo.licence.' + l], 'string');
  assert.equal(typeof WORDS['seal.zenodo.step.5.restrictedOnly'], 'string');
});
