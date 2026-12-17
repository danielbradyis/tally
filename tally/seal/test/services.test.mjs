/* The three timestamp services of version 1 (services.mjs): the data, each service's real reply checked against the
   certificate shipped for it, and the order they are tried in (fake network, no real call).
   Fixtures: sectigo.tsr (18 Nov 2026), digicert-2026-11-28.tsr and freetsa.tsr (28 Nov 2026) are real replies to the
   one request sectigo.tsq, which carries only the SHA-512 of sample-plan.json (test data) and a nonce.
   Run from tally:  node --test seal/test/services.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, X509Certificate } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import { SERVICES, MIN_GAP_MS, anchorsOf, triesNext, requestStamp } from '../services.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const plan = () => JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'));
const HASH = await S.digest('SHA-512', S.canonicalBytes(plan()));
const NONCE = S.fromHex('619e4f24e9559e53');
const REAL = { sectigo: 'sectigo.tsr', digicert: 'digicert-2026-11-28.tsr', freetsa: 'freetsa.tsr' };
const refused = code => e => e instanceof S.SealError && e.code === code;
/* a fake network: per service id, a reply (bytes), a NetReply, or a code to reject with; records every call */
function net(plan) {
  const calls = [];
  const send = async (service, der) => {
    calls.push({ id: service.id, url: service.url, der });
    const r = plan[service.id];
    if (typeof r === 'string') throw r;
    if (typeof r === 'function') return r(der);
    return r;
  };
  return { send, calls };
}
const ask = (n, more = {}) => requestStamp({ hash: HASH, send: n.send, nonce: NONCE, testNonce: true, now: () => 1000, ...more });

test('services: exactly Sectigo, DigiCert, FreeTSA, in that order, at the addresses the Rust allow-list holds', () => {
  assert.deepEqual(SERVICES.map(s => [s.id, s.url]), [['sectigo', 'https://timestamp.sectigo.com/qualified'], ['digicert', 'http://timestamp.digicert.com'], ['freetsa', 'https://freetsa.org/tsr']]);
  assert.deepEqual(SERVICES.map(s => s.encrypted), SERVICES.map(s => s.url.startsWith('https://')));
  assert.deepEqual(SERVICES.filter(s => !s.encrypted).map(s => s.id), ['digicert']);   /* the only plain-http one */
  assert.deepEqual(SERVICES.filter(s => s.qualified).map(s => s.id), ['sectigo']);
  assert.ok(!JSON.stringify(SERVICES).toLowerCase().includes('bosa') && !JSON.stringify(SERVICES).includes('belgium'));
  assert.equal(MIN_GAP_MS, 15000);
  assert.throws(() => { SERVICES.push({}); }, TypeError);
  assert.throws(() => { 'use strict'; SERVICES[0].url = 'https://evil.example/'; }, TypeError);
  const rust = readFileSync(fileURLToPath(new URL('../../src-tauri/src/seal_net.rs', import.meta.url)), 'utf8');
  const list = /const TSA: &\[&str\] = &\[([^\]]*)\];/.exec(rust)[1].match(/"[^"]+"/g).map(s => s.slice(1, -1));
  assert.deepEqual(list, SERVICES.map(s => s.url));
});

test('services: every shipped certificate is the one recorded (sha256, source, date) and is in date', async () => {
  for (const s of SERVICES) {
    const ders = await anchorsOf(s);
    assert.equal(ders.length, s.anchors.length);
    s.anchors.forEach((a, i) => {
      assert.equal(createHash('sha256').update(ders[i]).digest('hex'), a.sha256, s.id);
      assert.match(a.source, /^https?:\/\/[a-z.]+\//); assert.equal(a.fetched, '2026-11-28');
      const x = new X509Certificate(ders[i]);
      assert.ok(x.subject.includes(a.name.split(' (')[0]), s.id + ' name');
      assert.equal(new Date(x.validTo).toISOString().slice(0, 10), a.notAfter, s.id);
      assert.ok(x.ca, s.id + ' is a CA certificate');
    });
  }
  assert.equal((await anchorsOf('freetsa')).length, 1);
  await assert.rejects(anchorsOf('bosa'), refused('service-not-listed'));
  await assert.rejects(anchorsOf({ ...SERVICES[0] }), refused('service-not-listed'));   /* a copy is not the listed entry */
});

test('services: the Sectigo certificate is the one in the Spanish trusted list', () => {
  const xml = readFileSync(fileURLToPath(new URL('./fixtures/trust-lists/ES-2026-11-04.xml', import.meta.url)), 'utf8').replace(/\s+/g, '');
  assert.ok(xml.includes(SERVICES[0].anchors[0].der));
});

for (const s of SERVICES) {
  test('services: a real ' + s.name + ' reply passes readResponse against the certificate shipped for it, and no other', async () => {
    const r = await S.readResponse(fx(REAL[s.id]), { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: await anchorsOf(s) });
    assert.equal(r.trusted, true); assert.equal(r.nonceChecked, true); assert.equal(r.status, 'granted');
    assert.equal(createHash('sha256').update(r.chain[r.chain.length - 1]).digest('hex'), s.anchors[0].sha256);
    for (const other of SERVICES.filter(o => o !== s))
      await assert.rejects(S.readResponse(fx(REAL[s.id]), { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: await anchorsOf(other) }), refused('untrusted'));
  });
}
test('services: the older real replies (18 Nov 2026) pass too', async () => {
  const d = await S.readResponse(fx('digicert.tsr'), { hash: HASH, alg: 'SHA-512', nonce: S.fromHex('3798a8ed528389c8'), roots: await anchorsOf('digicert') });
  assert.equal(d.trusted, true);
});

test('requestStamp: the first service answers; one call, carrying the fingerprint and nothing else', async () => {
  const n = net({ sectigo: fx('sectigo.tsr') }), seen = [];
  const r = await ask(n, { log: a => seen.push(a) });
  assert.equal(r.ok, true); assert.equal(r.service, 'sectigo'); assert.equal(r.time, '2026-11-18T17:16:41.000Z'); assert.equal(r.result.trusted, true);
  assert.deepEqual(n.calls.map(c => c.url), ['https://timestamp.sectigo.com/qualified']);
  assert.deepEqual(n.calls[0].der, fx('sectigo.tsq'));   /* version, hash algorithm, the 64-byte hash, nonce, certReq */
  assert.deepEqual(r.attempts, [{ service: 'sectigo', url: 'https://timestamp.sectigo.com/qualified', started: 1000, ms: 0, size: fx('sectigo.tsr').length, outcome: 'ok' }]);
  assert.deepEqual(seen, r.attempts);
  assert.deepEqual(r.reply, fx('sectigo.tsr')); assert.deepEqual(r.nonce, NONCE);
});

test('requestStamp: the NetReply shape of the Rust command is read the same', async () => {
  const body = Buffer.from(fx('sectigo.tsr')).toString('base64');
  const r = await ask(net({ sectigo: { url: 'x', finalUrl: 'x', status: 200, size: 1, ms: 1, started: 0, body } }));
  assert.equal(r.ok, true);
  for (const bad of [{ body: body + '!' }, { body: 5 }, {}, null, 'text', { body: 'A'.repeat(1400000) }]) {
    const n = net({ sectigo: () => bad, digicert: fx('digicert-2026-11-28.tsr') });
    const b = await ask(n);
    assert.deepEqual([b.ok, b.reason, b.code, n.calls.length], [false, 'bad-reply', 'bad-reply', 1]);
  }
});

test('requestStamp: falls to the next service when one cannot be reached or refuses, in order', async () => {
  for (const code of ['seal-net-timeout', 'seal-net-connect', 'seal-net-host-not-found', 'seal-net-tls', 'seal-net-status-503', 'seal-net-status-429', 'seal-net-too-many-redirects']) {
    const n = net({ sectigo: code, digicert: fx('digicert-2026-11-28.tsr') });
    const r = await ask(n);
    assert.equal(r.ok, true, code); assert.equal(r.service, 'digicert');
    assert.deepEqual(r.attempts.map(a => [a.service, a.outcome]), [['sectigo', code], ['digicert', 'ok']]);
  }
  const n = net({ sectigo: 'seal-net-connect', digicert: S.fromHex('30053003020102'), freetsa: fx('freetsa.tsr') });   /* DigiCert: status 2, rejection */
  const r = await ask(n);
  assert.equal(r.service, 'freetsa'); assert.equal(r.result.trusted, true);
  assert.deepEqual(n.calls.map(c => c.id), ['sectigo', 'digicert', 'freetsa']);
  assert.deepEqual(r.attempts.map(a => a.outcome), ['seal-net-connect', 'refused', 'ok']);
});

test('requestStamp: every service down gives "unreachable", with each call listed', async () => {
  const n = net({ sectigo: 'seal-net-connect', digicert: 'seal-net-timeout', freetsa: 'seal-net-status-500' });
  const r = await ask(n);
  assert.deepEqual([r.ok, r.reason, r.code, r.service, r.attempts.length], [false, 'unreachable', 'seal-net-status-500', null, 3]);
});

test('requestStamp: a bad reply is an error and no other service is asked', async () => {
  const good = fx('sectigo.tsr'), flipped = good.slice(); flipped[good.length - 20] ^= 1;
  const cases = {
    'bad-der': good.slice(0, good.length - 1),
    'nonce-mismatch': fx('digicert.tsr'),                 /* a real reply, to another request */
    'untrusted': fx('freetsa.tsr'),                       /* a real reply, signed by another service */
    'no-token': S.fromHex('30053003020100'),
    'bad-reply': new Uint8Array((1 << 20) + 1),
  };
  for (const [code, bytes] of Object.entries(cases)) {
    const n = net({ sectigo: bytes, digicert: fx('digicert-2026-11-28.tsr'), freetsa: fx('freetsa.tsr') });
    const r = await ask(n);
    assert.deepEqual([r.ok, r.reason, r.code, r.service], [false, 'bad-reply', code, 'sectigo'], code);
    assert.equal(n.calls.length, 1, code + ': nothing was sent to another service');
  }
  const n = net({ sectigo: flipped, digicert: fx('digicert-2026-11-28.tsr') });
  const r = await ask(n);
  assert.equal(r.reason, 'bad-reply'); assert.equal(n.calls.length, 1);
  const html = net({ sectigo: new TextEncoder().encode('<html>502</html>'), digicert: fx('digicert-2026-11-28.tsr') });
  assert.equal((await ask(html)).reason, 'bad-reply'); assert.equal(html.calls.length, 1);
  const m = net({ sectigo: 'seal-net-too-large', digicert: fx('digicert-2026-11-28.tsr') });   /* the Rust size cap */
  assert.deepEqual([(await ask(m)).reason, m.calls.length], ['stopped', 1]);
});

test('requestStamp: the person\'s "no" and local faults stop; no other service is asked', async () => {
  for (const code of ['seal-net-declined', 'seal-net-no-consent', 'seal-net-consent-busy', 'seal-net-consent-later', 'seal-net-consent-unavailable', 'seal-net-not-allowed', 'seal-net-bad-request', 'seal-net-busy', 'seal-net-no-roots']) {
    const n = net({ sectigo: code, digicert: fx('digicert-2026-11-28.tsr') });
    const r = await ask(n);
    assert.deepEqual([r.ok, r.reason, r.code, n.calls.length], [false, 'stopped', code, 1], code);
    assert.equal(triesNext(code), false);
  }
  /* what send throws is untrusted: only a plain code is passed on */
  for (const thrown of [new Error('<img src=x onerror=alert(1)>'), '<script>', { code: 'A B' }, undefined, 'x'.repeat(65)]) {
    const n = net({ sectigo: () => { throw thrown; } });
    assert.equal((await ask(n)).code, 'seal-net-failed');
  }
});

test('requestStamp: a fresh nonce for every service asked; a reply to the earlier nonce is refused', async () => {
  const n = net({ sectigo: 'seal-net-connect', digicert: 'seal-net-connect', freetsa: fx('freetsa.tsr') });
  const r = await requestStamp({ hash: HASH, send: n.send });
  assert.deepEqual([r.ok, r.reason, r.code], [false, 'bad-reply', 'nonce-mismatch']);
  assert.equal(new Set(n.calls.map(c => S.toHex(c.der))).size, 3);
  for (const c of n.calls) assert.equal(c.der.length, fx('sectigo.tsq').length);
});

test('requestStamp: a call that never answers is cut off and the next service is tried', async () => {
  let fire = null;
  const timer = { set: f => { fire = f; return 1; }, clear: () => {} };
  const n = net({ sectigo: () => new Promise(() => {}), digicert: fx('digicert-2026-11-28.tsr') });
  const p = ask(n, { timer });
  while (!fire) await new Promise(r => setImmediate(r));
  fire();
  const r = await p;
  assert.deepEqual(r.attempts.map(a => [a.service, a.outcome]), [['sectigo', 'seal-net-timeout'], ['digicert', 'ok']]);
});

test('requestStamp: only listed services, each once; the choice and order can be narrowed', async () => {
  const n = net({ freetsa: fx('freetsa.tsr') });
  const r = await ask(n, { services: ['freetsa'] });
  assert.deepEqual([r.ok, r.service, n.calls.length], [true, 'freetsa', 1]);
  for (const services of [['bosa'], [], ['sectigo', 'sectigo'], 'sectigo', [{ id: 'x', url: 'https://evil.example/' }], ['sectigo', 'digicert', 'freetsa', 'x']])
    await assert.rejects(ask(n, { services }), refused('service-not-listed'));
  await assert.rejects(requestStamp({ hash: new Uint8Array(32), send: n.send }), refused('bad-hash'));
  await assert.rejects(requestStamp({ hash: HASH }), refused('bad-send'));
  assert.equal(n.calls.length, 1);
});
