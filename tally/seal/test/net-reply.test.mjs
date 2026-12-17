/* What the page does with the reply of the Rust command tsa_request (tally/src-tauri/src/seal_net.rs): the command
   returns the bytes untouched (base64 in `body`), and only readResponse decides. These tests feed readResponse the
   replies a network could hand back (malformed, for another request, for another hash) and check each is refused.
   Run from tally/seal:  node --test test/  */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const plan = () => JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'));
const HASH = await S.digest('SHA-512', S.canonicalBytes(plan()));   /* the fingerprint the fixture request carries */
const NONCE = S.fromHex('619e4f24e9559e53');
const refused = (...codes) => (e) => e instanceof S.SealError && codes.includes(e.code);
/* the NetReply shape the command returns */
const netReply = bytes => ({ url: 'https://timestamp.sectigo.com/qualified', finalUrl: 'https://timestamp.sectigo.com/qualified',
  status: 200, size: bytes.length, ms: 1, started: 0, body: Buffer.from(bytes).toString('base64') });
const bytesOf = reply => new Uint8Array(Buffer.from(reply.body, 'base64'));
const check = (bytes, opts = {}) => S.readResponse(bytesOf(netReply(bytes)), { hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: false, ...opts });

test('net reply: the real Sectigo reply, passed back untouched, is accepted', async () => {
  const r = await check(fx('sectigo.tsr'));
  assert.ok(r);
});

test('net reply: the request the fixture reply answers is the one the Rust tests send', () => {
  const req = S.buildRequest({ hash: HASH, alg: 'SHA-512', nonce: NONCE, roots: false });
  assert.deepEqual(req.der, fx('sectigo.tsq'));
});

test('net reply: malformed DER is refused', async () => {
  const good = fx('sectigo.tsr');
  const cases = [
    new Uint8Array(0),
    new TextEncoder().encode('<html><body>502 Bad Gateway</body></html>'),
    good.slice(0, good.length - 1),
    good.slice(0, 40),
    Uint8Array.of(...good, 0),
    Uint8Array.of(0x30, 0x84, 0xff, 0xff, 0xff, 0xff),
    (() => { const b = good.slice(); b[0] = 0x31; return b; })(),
  ];
  for (const b of cases) await assert.rejects(check(b), e => e instanceof S.SealError, `length ${b.length}`);
});

test('net reply: a reply for another request (nonce mismatch) is refused', async () => {
  await assert.rejects(check(fx('sectigo.tsr'), { nonce: S.fromHex('3798a8ed528389c8') }), refused('nonce-mismatch'));
  await assert.rejects(check(fx('digicert.tsr')), refused('nonce-mismatch', 'imprint-mismatch'));
});

test('net reply: a reply for another hash is refused', async () => {
  const other = HASH.slice(); other[0] ^= 1;
  await assert.rejects(check(fx('sectigo.tsr'), { hash: other }), refused('imprint-mismatch'));
});

test('net reply: without trust anchors nothing is accepted', async () => {
  await assert.rejects(check(fx('sectigo.tsr'), { roots: undefined }), refused('no-trust-anchors'));
});
