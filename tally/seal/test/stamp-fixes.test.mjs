/* Fix round of 28 November 2026 (stamp-build): each fault found by review, kept as a test.
   1. a reply that carries a certificate which cannot be read was accepted (the unreadable extra was skipped);
   2. the tests-only nonce option could switch the nonce off;
   3. Sectigo was anchored at its intermediate CA only;
   4. an item removed during a run was still attached.
   Run from tally:  node --test seal/test/stamp-fixes.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';
import * as F from './forge.mjs';
import { SERVICES, anchorsOf, requestStamp } from '../services.mjs';
import { createQueue, attachStamp, itemFor, QUEUE_FORMAT } from '../stamp-queue.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const HASH = await S.digest('SHA-512', S.canonicalBytes(JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'))));
const SHA = S.toHex(HASH), NONCE = S.fromHex('619e4f24e9559e53');
const REAL = { sectigo: 'sectigo.tsr', digicert: 'digicert-2026-11-28.tsr', freetsa: 'freetsa.tsr' };
const refused = code => e => e instanceof S.SealError && e.code === code;
const flip = (bytes, at) => { const out = bytes.slice(); out[at] ^= 0x01; return out; };
/* the three copies the reviewer found: one bit changed inside a certificate the signature does not cover */
const TAMPERED = [['sectigo', 2281], ['digicert', 3725], ['digicert', 4022]];
const tally = async (id, der, roots) => { try { await S.readResponse(der, { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots }); return true; } catch (e) { if (e instanceof S.SealError) return false; throw e; } };
let openssl = false; try { execFileSync('openssl', ['version'], { stdio: 'pipe' }); openssl = true; } catch { /* skipped */ }

test('fix 1: a reply with an unreadable certificate is refused as a bad reply (the three copies found by review)', async () => {
  for (const [id, at] of TAMPERED) {
    const bad = flip(fx(REAL[id]), at);
    for (const roots of [await anchorsOf(id), false])
      await assert.rejects(S.readResponse(bad, { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots }), refused('bad-reply'), id + ' byte ' + at);
    assert.throws(() => S.certificatesIn(bad), S.SealError);
    /* through requestStamp: an error, and no other service is asked */
    const calls = [];
    const r = await requestStamp({ hash: HASH, nonce: NONCE, testNonce: true, services: [id, ...SERVICES.map(s => s.id).filter(x => x !== id)],
      send: async s => { calls.push(s.id); return s.id === id ? bad : fx(REAL[s.id]); } });
    assert.deepEqual([r.ok, r.reason, r.code, calls], [false, 'bad-reply', 'bad-reply', [id]]);
  }
});

test('fix 1: a stored reply with an unreadable certificate is not attached (the waiting list checks it again)', async () => {
  for (const [id, at] of TAMPERED) {
    const text = JSON.stringify({ format: QUEUE_FORMAT, version: 1, lastSent: {}, items: [{ id: 'TLY-T', sha512: SHA, added: 1, tries: 1, lastTry: 1, state: 'stamped', error: null,
      stamp: { service: id, reply: Buffer.from(flip(fx(REAL[id]), at)).toString('base64'), nonce: S.toHex(NONCE) } }] });
    const attached = [];
    const q = createQueue({ store: { load: async () => text, save: async () => {} }, send: async () => { throw 'seal-net-connect'; }, agreed: () => true, attach: async g => { attached.push(g); } });
    await q.load(); await q.run();
    assert.equal(attached.length, 0);
    assert.deepEqual(q.items().map(i => [i.state, i.error]), [['held', { code: 'bad-reply', service: null }]]);
  }
});

const planInput = () => ({
  program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: 'ABCDEFGHJKMNPQRSTVWXYZ01', date: '2026-11-18', serial: 1,
  answers: { q_question: 'Does treatment A change wing length?', s_unit: 'fly', s_groups: ['control', 'treatment A'], r_pick: 'tally', r_codes: 'codes' },
  derived: { unit: 'one fly', n: 24, perGroup: 12, countsAsOne: 'Each fly is measured once.', mainMeasure: 'wing length', direction: 'two-sided', policy: '1', treeRow: 'T2' },
});
const find = (hay, needle) => { outer: for (let i = 0; i <= hay.length - needle.length; i++) { for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer; return i; } return -1; };
test('fix 1: sealFile, attachStamp and checking a saved file refuse a token with an unreadable extra certificate', async () => {
  const auth = await F.authority(), extra = (await F.authority()).inter.der;   /* a readable certificate nothing relies on */
  const local = await R.sealFile(R.planRecord(planInput())), entry = await itemFor(local);
  const good = await F.token({ hash: S.fromHex(entry.sha512), signerCert: auth.signer, signerKeys: auth.signerKeys, certs: [auth.signer.der, auth.inter.der, extra], time: new Date(Date.UTC(2026, 10, 20, 9, 0, 0)) });
  const at = find(good, extra);
  assert.ok(at > 0);
  const bad = good.slice(); bad[at + 4] ^= 0x01;   /* the tag of the extra certificate's first part: no longer a certificate */
  const roots = [auth.root.der];
  const stamped = await R.sealFile(R.planRecord(planInput()), { reply: good, roots });
  assert.equal((await R.verifyFile(stamped, { roots })).level, 'verified');
  await assert.rejects(R.sealFile(R.planRecord(planInput()), { reply: bad, roots }), refused('bad-reply'));
  await assert.rejects(R.sealFile(R.planRecord(planInput()), { reply: bad, roots: false }), refused('bad-reply'));
  await assert.rejects(attachStamp(local, { id: entry.id, reply: bad, roots }), refused('bad-reply'));
  /* a saved file whose token was changed the same way */
  const tok = R.fromBase64(stamped.stamp.token), tokAt = find(tok, extra);
  const changed = JSON.parse(JSON.stringify(stamped)); const t2 = tok.slice(); t2[tokAt + 4] ^= 0x01; changed.stamp.token = R.toBase64(t2);
  for (const o of [{ roots }, {}]) {
    const v = await R.verifyFile(changed, o);
    assert.equal(v.ok, false); assert.equal(v.level, 'changed'); assert.equal(v.checks.token, 'invalid');
  }
});

test('fix 1: Tally never accepts a real reply with one bit changed that OpenSSL refuses (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tally-flip-'));
  try {
    for (const s of SERVICES) {
      const good = fx(REAL[s.id]), roots = await anchorsOf(s);
      const pem = roots.map(d => '-----BEGIN CERTIFICATE-----\n' + Buffer.from(d).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n').join('');
      writeFileSync(join(dir, 'r.pem'), pem);
      const ossl = der => {
        writeFileSync(join(dir, 't.tsr'), der);
        try { return execFileSync('openssl', ['ts', '-verify', '-digest', SHA, '-in', join(dir, 't.tsr'), '-CAfile', join(dir, 'r.pem'), '-partial_chain'], { stdio: 'pipe' }).toString().includes('Verification: OK'); } catch { return false; }
      };
      assert.equal(ossl(good), true, s.id + ': OpenSSL accepts the real reply');
      assert.equal(await tally(s.id, good, roots), true);
      const places = new Set(TAMPERED.filter(([id]) => id === s.id).map(([, at]) => at));
      for (let at = 5; at < good.length; at += 61) places.add(at);
      let both = 0;
      for (const at of places) {
        const bad = flip(good, at), t = await tally(s.id, bad, roots), o = ossl(bad);
        if (t) { assert.equal(o, true, s.id + ' byte ' + at + ': Tally accepts what OpenSSL refuses'); both++; }
      }
      for (const [id, at] of TAMPERED) if (id === s.id) assert.equal(ossl(flip(good, at)), false, 'OpenSSL refuses byte ' + at);
      assert.ok(both < places.size / 2, s.id + ': the changed bits both accept are in carried certificates that neither reader relies on (the copy of the trusted one, signatures of extras)');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fix 2: the tests-only nonce is bytes of 8 or more, only with the test flag; it can never switch the nonce off', async () => {
  const send = async () => fx('sectigo.tsr');
  for (const nonce of [false, null, 0, '', 'abc', [1, 2, 3, 4, 5, 6, 7, 8], new Uint8Array(0), new Uint8Array(7), new Uint8Array(33)]) {
    await assert.rejects(requestStamp({ hash: HASH, send, nonce, testNonce: true }), refused('bad-nonce'), String(nonce));
    assert.throws(() => createQueue({ send, agreed: () => true, attach: async () => {}, nonce, testNonce: true }), refused('bad-nonce'), String(nonce));
  }
  await assert.rejects(requestStamp({ hash: HASH, send, nonce: NONCE }), refused('bad-nonce'));   /* no flag: refused even when it is bytes */
  assert.throws(() => createQueue({ send, agreed: () => true, attach: async () => {}, nonce: NONCE }), refused('bad-nonce'));
  assert.equal((await requestStamp({ hash: HASH, send, nonce: NONCE, testNonce: true })).ok, true);
  /* without the option every request carries a fresh nonce, and a reply with none (or another) is refused */
  const seen = [];
  const r = await requestStamp({ hash: HASH, services: ['sectigo'], send: async (s, der) => { seen.push(der); return fx('sectigo.tsr'); } });
  assert.deepEqual([r.ok, r.code], [false, 'nonce-mismatch']);
  assert.equal(seen[0].length, fx('sectigo.tsq').length);
});

test('fix 3: Sectigo is anchored at its root R45 as well as the qualified CA R35, each with its source and sha256', async () => {
  const names = SERVICES[0].anchors.map(a => a.name);
  assert.deepEqual(names, ['Sectigo Qualified Time Stamping CA R35', 'Sectigo Qualified Time Stamping Root R45']);
  const [r35, r45] = await anchorsOf('sectigo');
  assert.equal(createHash('sha256').update(r45).digest('hex'), 'f871f8976b4068d700d5f281084b4a29eaf4b8f35743330ba062fab46f58c2ed');
  assert.equal(SERVICES[0].anchors[1].source, 'http://crt.sectigo.com/SectigoQualifiedTimeStampingRootR45.crt');
  const viaRoot = await S.readResponse(fx('sectigo.tsr'), { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: [r45] });
  assert.equal(viaRoot.trusted, true); assert.equal(viaRoot.chain.length, 3); assert.deepEqual(viaRoot.chain[2], r45);
  const viaCa = await S.readResponse(fx('sectigo.tsr'), { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: [r35] });
  assert.equal(viaCa.chain.length, 2);
  for (const other of ['digicert.tsr', 'freetsa.tsr']) await assert.rejects(S.readResponse(fx(other), { hash: HASH, alg: 'SHA-512', roots: [r45] }), refused('untrusted'));
});

test('fix 4: an item removed while its request is under way is not attached', async () => {
  const attached = []; let q, t = 1000;
  q = createQueue({ nonce: NONCE, testNonce: true, now: () => t, sleep: async ms => { t += ms; }, agreed: () => true, online: () => true,
    send: async () => { await q.remove('TLY-A'); return fx('sectigo.tsr'); }, attach: async g => { attached.push(g.id); } });
  await q.load();
  await q.add({ id: 'TLY-A', sha512: SHA }); await q.add({ id: 'TLY-B', sha512: SHA });
  const r = await q.run();
  assert.deepEqual(attached, ['TLY-B']);
  assert.deepEqual([r.stamped, r.attached, r.left], [['TLY-B'], ['TLY-B'], 0]);
  /* removed while a stored reply is being checked again (before attach) */
  const text = JSON.stringify({ format: QUEUE_FORMAT, version: 1, lastSent: {}, items: [{ id: 'TLY-C', sha512: SHA, added: 1, tries: 1, lastTry: 1, state: 'stamped', error: null,
    stamp: { service: 'sectigo', reply: Buffer.from(fx('sectigo.tsr')).toString('base64'), nonce: S.toHex(NONCE) } }] });
  const got = [];
  const q2 = createQueue({ store: { load: async () => text, save: async () => {} }, send: async () => { throw 'seal-net-connect'; }, agreed: () => true, attach: async g => { got.push(g.id); } });
  await q2.load();
  const p = q2.run(); await q2.remove('TLY-C'); await p;
  assert.deepEqual(got, []);
});
