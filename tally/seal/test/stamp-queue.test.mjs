/* The waiting list for timestamps (stamp-queue.mjs): fake network, fake clock, a store kept in memory. The replies
   are the real ones of test/fixtures (all answer one request, for the SHA-512 of sample-plan.json: test data only).
   Run from tally:  node --test seal/test/stamp-queue.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';
import * as F from './forge.mjs';
import { MIN_GAP_MS } from '../services.mjs';
import { createQueue, memoryStore, parseQueueText, itemFor, attachStamp, MAX_ITEMS, QUEUE_FORMAT } from '../stamp-queue.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const HASH = await S.digest('SHA-512', S.canonicalBytes(JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'))));
const SHA = S.toHex(HASH), NONCE = S.fromHex('619e4f24e9559e53');
const GOOD = { sectigo: fx('sectigo.tsr'), digicert: fx('digicert-2026-11-28.tsr'), freetsa: fx('freetsa.tsr') };
const refused = code => e => e instanceof S.SealError && e.code === code;
const id = n => 'TLY-TEST-' + n;

/* a whole fake world: clock (sleep moves it), network (per service: bytes, a code to reject with, or a function),
   store, the screen's consent, the connection, and the records replies are attached to */
function world(o = {}) {
  const w = { t: 1_000_000, net: { ...GOOD, ...(o.net || {}) }, calls: [], sleeps: [], saves: 0, attached: [], agreed: true, online: true, attachFails: false, saveFails: false, log: [] };
  let text = o.text === undefined ? null : o.text;
  w.store = { load: async () => text, save: async t => { if (w.saveFails) throw new Error('disk full'); text = t; w.saves++; } };
  w.text = () => text;
  w.stored = () => JSON.parse(text);
  w.make = () => createQueue({
    store: w.store, nonce: NONCE, testNonce: true, now: () => w.t, sleep: async ms => { w.sleeps.push(ms); w.t += ms; },
    agreed: () => w.agreed, online: () => w.online, log: a => w.log.push(a),
    send: async (service, der) => {
      w.calls.push({ id: service.id, url: service.url, at: w.t, der });
      w.t += 200;
      const r = w.net[service.id];
      if (typeof r === 'string') throw r;
      return typeof r === 'function' ? r(der) : r;
    },
    attach: async got => { if (w.attachFails) throw new Error('file is open elsewhere'); w.attached.push(got); },
  });
  w.q = w.make();
  return w;
}
const loaded = async o => { const w = world(o); await w.q.load(); return w; };

test('queue: a sealed fingerprint waits; nothing is sent while offline or before the person agrees', async () => {
  const w = await loaded();
  await w.q.add({ id: id(1), sha512: SHA });
  w.online = false;
  assert.deepEqual(await w.q.run(), { ran: false, reason: 'offline', stamped: [], attached: [], attempts: [], left: 1 });
  w.online = true; w.agreed = false;
  assert.equal((await w.q.run()).reason, 'no-consent');
  for (const notYes of [undefined, 1, 'yes', {}]) { w.agreed = notYes; assert.equal((await w.q.run()).reason, 'no-consent'); }
  assert.equal(w.calls.length, 0);
  assert.deepEqual(w.q.items().map(i => [i.id, i.state, i.tries]), [[id(1), 'waiting', 0]]);
});

test('queue: online and agreed, the item is sent, the reply attaches to its record and the item leaves', async () => {
  const w = await loaded();
  await w.q.add({ id: id(1), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual([r.ran, r.reason, r.stamped, r.attached, r.left], [true, null, [id(1)], [id(1)], 0]);
  assert.deepEqual(w.calls.map(c => c.url), ['https://timestamp.sectigo.com/qualified']);
  assert.deepEqual(w.calls[0].der, fx('sectigo.tsq'));   /* the fingerprint and a nonce: nothing else leaves */
  const got = w.attached[0];
  assert.deepEqual([got.id, got.sha512, got.service, got.time], [id(1), SHA, 'sectigo', '2026-11-18T17:16:41.000Z']);
  assert.deepEqual(got.reply, GOOD.sectigo); assert.deepEqual(got.nonce, NONCE); assert.equal(got.roots.length, 2);   /* Sectigo: its qualified CA and its root */
  assert.deepEqual(r.attempts.map(a => [a.service, a.url, a.outcome]), [['sectigo', 'https://timestamp.sectigo.com/qualified', 'ok']]);
  assert.deepEqual(w.log, r.attempts);   /* every network call is shown */
  assert.deepEqual(w.q.items(), []); assert.deepEqual(w.stored().items, []);
});

test('queue: what is stored holds the ID and the fingerprint only', async () => {
  const w = await loaded();
  await w.q.add({ id: id(1), sha512: SHA, record: { secret: 'wing length' }, name: 'A Person' });
  assert.deepEqual(w.stored(), { format: QUEUE_FORMAT, version: 1, lastSent: {},
    items: [{ id: id(1), sha512: SHA, added: 1_000_000, tries: 0, lastTry: null, state: 'waiting', error: null, stamp: null }] });
  assert.ok(!w.text().includes('wing') && !w.text().includes('Person'));
});

test('queue: at least 15 seconds between two sends to one service', async () => {
  const w = await loaded();
  for (const n of [1, 2, 3]) await w.q.add({ id: id(n), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual(r.attached, [id(1), id(2), id(3)]);
  const at = w.calls.map(c => c.at);
  assert.equal(at.length, 3);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= MIN_GAP_MS, 'gap ' + (at[i] - at[i - 1]));
  assert.deepEqual(w.sleeps, [MIN_GAP_MS, MIN_GAP_MS]);   /* counted from the end of the call before */
});

test('queue: the gap is kept per service, across runs and across a restart', async () => {
  const w = await loaded({ net: { sectigo: 'seal-net-connect' } });
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.add({ id: id(2), sha512: SHA });
  await w.q.run();
  /* each item: Sectigo (down), then DigiCert; the second item waits for Sectigo's gap, which covers DigiCert's too */
  assert.deepEqual(w.calls.map(c => c.id), ['sectigo', 'digicert', 'sectigo', 'digicert']);
  assert.ok(w.calls[2].at - w.calls[0].at >= MIN_GAP_MS); assert.ok(w.calls[3].at - w.calls[1].at >= MIN_GAP_MS);
  /* restart 5 s later: a new queue on the same store still waits out the rest of the gap */
  w.t += 5000;
  const q2 = w.make(); await q2.load();
  await q2.add({ id: id(3), sha512: SHA });
  const before = w.calls.length;
  await q2.run();
  assert.ok(w.calls[before].at - w.calls[2].at >= MIN_GAP_MS);
  /* a later run after a long pause does not wait at all */
  w.t += 60_000; w.sleeps.length = 0;
  await q2.add({ id: id(4), sha512: SHA }); await q2.run();
  assert.equal(w.sleeps.filter(ms => ms > 0).length, 0);
  /* a clock set back (the stored time is in the future) waits one gap, never longer */
  w.t -= 3_600_000; w.sleeps.length = 0;
  await q2.add({ id: id(5), sha512: SHA }); await q2.run();
  assert.ok(w.sleeps.length > 0 && w.sleeps.every(ms => ms <= MIN_GAP_MS));
});

test('queue: survives a restart; a waiting item is sent by the next program run', async () => {
  const w = await loaded();
  w.online = false;
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.run();
  const q2 = w.make();
  await assert.rejects(q2.add({ id: id(2), sha512: SHA }), refused('queue-not-loaded'));
  await assert.rejects(q2.run(), refused('queue-not-loaded'));
  assert.deepEqual((await q2.load()).map(i => [i.id, i.state]), [[id(1), 'waiting']]);
  w.online = true;
  assert.deepEqual((await q2.run()).attached, [id(1)]);
});

test('queue: no service reachable keeps the item, counts the try and stops the run', async () => {
  const w = await loaded({ net: { sectigo: 'seal-net-connect', digicert: 'seal-net-timeout', freetsa: 'seal-net-status-503' } });
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.add({ id: id(2), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual([r.reason, r.left, r.attempts.length], ['unreachable', 2, 3]);
  assert.equal(w.calls.length, 3);   /* the second item is not tried against a network that is down */
  assert.deepEqual(w.q.items().map(i => [i.state, i.tries, i.error]), [['waiting', 1, { code: 'seal-net-status-503', service: null }], ['waiting', 0, null]]);
  Object.assign(w.net, GOOD); w.t += 60_000;
  assert.deepEqual((await w.q.run()).attached, [id(1), id(2)]);
});

test('queue: a bad reply holds the item with its code, asks no other service, and is sent again only on retry', async () => {
  const cut = GOOD.sectigo.slice(0, GOOD.sectigo.length - 1);
  const w = await loaded({ net: { sectigo: cut } });
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.add({ id: id(2), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual([r.reason, r.left, r.stamped], ['bad-reply', 2, []]);
  assert.deepEqual(w.calls.map(c => c.id), ['sectigo']);
  assert.deepEqual(w.q.items().map(i => [i.state, i.error]), [['held', { code: 'bad-der', service: 'sectigo' }], ['waiting', null]]);
  assert.equal(w.attached.length, 0);
  /* the held item is not sent again by later runs or after a restart */
  w.t += 60_000; w.net.sectigo = GOOD.sectigo;
  const q2 = w.make(); await q2.load();
  assert.deepEqual((await q2.run()).attached, [id(2)]);
  assert.deepEqual(q2.items().map(i => [i.id, i.state]), [[id(1), 'held']]);
  assert.equal(await q2.retry(id(9)), false);
  assert.equal(await q2.retry(id(1)), true);
  w.t += 60_000;
  assert.deepEqual((await q2.run()).attached, [id(1)]);
});

test('queue: the person\'s "no" in the host dialog stops the run and keeps every item waiting', async () => {
  const w = await loaded({ net: { sectigo: 'seal-net-declined' } });
  await w.q.add({ id: id(1), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual([r.reason, r.left, w.calls.length], ['stopped', 1, 1]);
  assert.deepEqual(w.q.items().map(i => [i.state, i.error.code]), [['waiting', 'seal-net-declined']]);
});

test('queue: a reply that cannot be attached yet is kept, and attached later without another send', async () => {
  const w = await loaded();
  w.attachFails = true;
  await w.q.add({ id: id(1), sha512: SHA });
  const r = await w.q.run();
  assert.deepEqual([r.stamped, r.attached, r.left], [[id(1)], [], 1]);
  assert.deepEqual(w.q.items().map(i => [i.state, i.service, i.error]), [['stamped', 'sectigo', { code: 'attach-failed', service: 'sectigo' }]]);
  /* restart, offline, consent withdrawn: attaching needs no network */
  const q2 = w.make(); await q2.load();
  w.attachFails = false; w.online = false; w.agreed = false;
  const r2 = await q2.run();
  assert.deepEqual([r2.attached, r2.left, r2.reason], [[id(1)], 0, null]);
  assert.equal(w.calls.length, 1);
  assert.deepEqual(w.attached[0].reply, GOOD.sectigo);
});

test('queue: a stored reply is checked again before it is attached', async () => {
  const w = await loaded();
  w.attachFails = true;
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.run();
  const tampered = w.stored();
  tampered.items[0].stamp.reply = Buffer.from(GOOD.freetsa).toString('base64');   /* a real reply, from another service */
  const w2 = world({ text: JSON.stringify(tampered) }); await w2.q.load();
  const r = await w2.q.run();
  assert.equal(w2.attached.length, 0);
  assert.deepEqual(w2.q.items().map(i => [i.state, i.error]), [['held', { code: 'untrusted', service: null }]]);
  assert.equal(r.left, 1); assert.equal(w2.calls.length, 0);
});

test('queue: stored text is untrusted; anything that is not a waiting list refuses the load and is not overwritten', async () => {
  const item = { id: id(1), sha512: SHA, added: 1, tries: 0, lastTry: null, state: 'waiting', error: null, stamp: null };
  const ok = { format: QUEUE_FORMAT, version: 1, items: [item], lastSent: { sectigo: 5 } };
  assert.deepEqual(parseQueueText(JSON.stringify(ok)), { items: [item], lastSent: { sectigo: 5 } });
  const bad = [
    '', 'not json', '[]', 'null', '{"format":"tally-stamp-queue"}', '{"__proto__":{"x":1}}',
    { ...ok, version: 2 }, { ...ok, format: 'other' }, { ...ok, extra: 1 }, { ...ok, items: {} }, { ...ok, lastSent: [] },
    { ...ok, lastSent: { 'evil.example': 5 } }, { ...ok, lastSent: { sectigo: -1 } }, { ...ok, lastSent: { sectigo: '5' } },
    { ...ok, items: [item, item] },
    { ...ok, items: [{ ...item, id: '<img src=x onerror=alert(1)>\n' }] }, { ...ok, items: [{ ...item, id: 'x'.repeat(65) }] },
    { ...ok, items: [{ ...item, sha512: SHA.toUpperCase() }] }, { ...ok, items: [{ ...item, sha512: SHA.slice(2) }] },
    { ...ok, items: [{ ...item, state: 'done' }] }, { ...ok, items: [{ ...item, state: 'stamped' }] }, { ...ok, items: [{ ...item, tries: 1.5 }] },
    { ...ok, items: [{ ...item, error: { code: '<b>', service: null } }] }, { ...ok, items: [{ ...item, error: { code: 'x', service: 'bosa' } }] },
    { ...ok, items: [{ ...item, stamp: { service: 'sectigo', reply: 'AAAA', nonce: '00' } }] },
    { ...ok, items: [{ ...item, state: 'stamped', stamp: { service: 'elsewhere', reply: 'AAAA', nonce: '00' } }] },
    { ...ok, items: [{ ...item, state: 'stamped', stamp: { service: 'sectigo', reply: '!!', nonce: '00' } }] },
    { ...ok, items: [{ ...item, state: 'stamped', stamp: { service: 'sectigo', reply: 'AAAA', nonce: 'zz' } }] },
    { ...ok, items: [{ ...item, more: 1 }] }, { ...ok, items: [null] },
    { ...ok, items: Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ ...item, id: 'I' + i })) },
  ];
  for (const b of bad) {
    const text = typeof b === 'string' ? b : JSON.stringify(b);
    assert.throws(() => parseQueueText(text), refused('queue-unreadable'), text.slice(0, 80));
    const w = world({ text });
    await assert.rejects(w.q.load(), refused('queue-unreadable'));
    await assert.rejects(w.q.add({ id: id(2), sha512: SHA }), refused('queue-not-loaded'));
    assert.equal(w.text(), text);
  }
  assert.throws(() => parseQueueText('x'.repeat(8 * 1024 * 1024 + 1)), refused('queue-unreadable'));
  /* the host may choose to start again */
  const w = world({ text: 'not json' });
  assert.deepEqual(await w.q.load({ fresh: true }), []);
  await w.q.add({ id: id(2), sha512: SHA });
  assert.equal(w.stored().items.length, 1);
});

test('queue: add refuses what is not an ID and a SHA-512; the same file twice is one item; the list has a limit', async () => {
  const w = await loaded();
  for (const e of [null, {}, { id: id(1) }, { id: '', sha512: SHA }, { id: 'a\nb', sha512: SHA }, { id: id(1), sha512: 'abc' }, { id: 5, sha512: SHA }])
    await assert.rejects(w.q.add(e), refused('bad-queue-item'));
  await w.q.add({ id: id(1), sha512: SHA }); await w.q.add({ id: id(1), sha512: SHA });
  assert.equal(w.q.items().length, 1);
  await assert.rejects(w.q.add({ id: id(1), sha512: 'a'.repeat(128) }), refused('queue-conflict'));
  assert.equal(await w.q.remove(id(1)), true); assert.equal(await w.q.remove(id(1)), false);
  assert.deepEqual(w.stored().items, []);
  const full = world({ text: JSON.stringify({ format: QUEUE_FORMAT, version: 1, lastSent: {}, items: Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: 'I' + i, sha512: SHA, added: 1, tries: 0, lastTry: null, state: 'waiting', error: null, stamp: null })) }) });
  await full.q.load();
  await assert.rejects(full.q.add({ id: id(1), sha512: SHA }), refused('queue-full'));
  for (const missing of ['send', 'agreed', 'attach']) {
    const o = { send: async () => {}, agreed: () => true, attach: async () => {} }; delete o[missing];
    assert.throws(() => createQueue(o), refused('bad-queue'));
  }
});

test('queue: one run at a time; a list that cannot be saved says so and sends nothing', async () => {
  const w = await loaded();
  await w.q.add({ id: id(1), sha512: SHA });
  const [a, b] = await Promise.all([w.q.run(), w.q.run()]);
  assert.deepEqual([a.reason, b.reason, w.calls.length], [null, 'busy', 1]);
  await w.q.add({ id: id(2), sha512: SHA });
  w.saveFails = true; w.t += 60_000;
  const r = await w.q.run();
  assert.deepEqual([r.reason, r.left, w.calls.length], ['not-saved', 1, 1]);
  await assert.rejects(w.q.add({ id: id(3), sha512: SHA }), refused('queue-not-saved'));
});

/* ---------- joining the reply to the sealed file (a made-up authority: forge.mjs) ---------- */
const planInput = () => ({
  program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: 'ABCDEFGHJKMNPQRSTVWXYZ01', date: '2026-11-18', serial: 1,
  answers: { q_question: 'Does treatment A change wing length?', s_unit: 'fly', s_groups: ['control', 'treatment A'], r_pick: 'tally', r_codes: 'codes' },
  derived: { unit: 'one fly', n: 24, perGroup: 12, countsAsOne: 'Each fly is measured once.', mainMeasure: 'wing length', direction: 'two-sided', policy: '1', treeRow: 'T2' },
});
test('attachStamp: a file sealed offline gets its stamp later and then verifies; a reply for another file is refused', async () => {
  const auth = await F.authority(), local = await R.sealFile(R.planRecord(planInput()));
  assert.equal(local.stamp, null);
  const entry = await itemFor(local);
  assert.deepEqual(entry, { id: local.id, sha512: local.fingerprint.sha512 });
  const reply = await F.token({ hash: S.fromHex(entry.sha512), signerCert: auth.signer, signerKeys: auth.signerKeys, certs: [auth.signer.der, auth.inter.der], time: new Date(Date.UTC(2026, 10, 20, 9, 0, 0)) });
  const got = { id: entry.id, sha512: entry.sha512, service: 'sectigo', reply, roots: [auth.root.der] };
  const stamped = await attachStamp(R.fileText(local), got);
  assert.equal(stamped.id, local.id); assert.deepEqual(stamped.record, local.record); assert.deepEqual(stamped.fingerprint, local.fingerprint);
  assert.equal(stamped.stamp.time, '2026-11-20T09:00:00.000Z');
  assert.deepEqual(stamped.statement.map(s => s.code).slice(0, 2), ['timestamped', 'verified-against-root']);
  assert.deepEqual(stamped, await R.sealFile(R.planRecord(planInput()), { reply, roots: [auth.root.der] }));   /* the same file as stamping at once */
  await assert.rejects(attachStamp(stamped, got), refused('already-stamped'));
  await assert.rejects(itemFor(stamped), refused('already-stamped'));
  await assert.rejects(attachStamp(local, { ...got, id: 'TLY-OTHER' }), refused('stamp-other-record'));
  const other = await R.sealFile(R.planRecord({ ...planInput(), serial: 2 }));
  await assert.rejects(attachStamp(other, { ...got, id: other.id }), refused('imprint-mismatch'));
  await assert.rejects(attachStamp(local, { ...got, roots: [(await F.authority()).root.der] }), e => e instanceof S.SealError && ['untrusted', 'chain-broken'].includes(e.code));   /* another authority's root */
  await assert.rejects(attachStamp(local, null), refused('bad-stamp'));
});
