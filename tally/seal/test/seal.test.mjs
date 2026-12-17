/* Tests for tally/seal/seal.mjs. Run from tally/seal:  node --test test/  */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const plan = () => JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'));
const PLAN_256 = '6d62f7306d75322b6155695b03a252c938b0c4a44f0cd33c0abf0a70b171a17e';
const NONCE = { sectigo: '619e4f24e9559e53', digicert: '3798a8ed528389c8' };
const refused = (code) => (e) => e instanceof S.SealError && e.code === code;
const find = (hay, needle) => { outer: for (let i = 0; i <= hay.length - needle.length; i++) { for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer; return i; } return -1; };
let openssl = null; try { execFileSync('openssl', ['version'], { stdio: 'pipe' }); openssl = true; } catch { openssl = false; }

/* ---- canonical form ---- */
test('canonical form: key order does not matter, at any depth', () => {
  const a = { b: 1, a: { y: [1, { q: 1, p: 2 }], x: 'é' }, c: null };
  const b = { c: null, a: { x: 'é', y: [1, { p: 2, q: 1 }] }, b: 1 };
  assert.equal(S.canonicalText(a), S.canonicalText(b));
  assert.equal(S.canonicalText(a), '{"a":{"x":"é","y":[1,{"p":2,"q":1}]},"b":1,"c":null}');
});
test('canonical form: list order does matter', () => {
  assert.notEqual(S.canonicalText({ a: [1, 2] }), S.canonicalText({ a: [2, 1] }));
});
test('canonical form: the RFC 8785 examples (numbers, escapes, key sorting by UTF-16 unit)', () => {
  assert.equal(S.canonicalText({ numbers: [333333333.33333329, 1E30, 4.50, 2e-3, 0.000000000000000000000000001], literals: [null, true, false] }),
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27]}');
  assert.equal(S.canonicalText({ string: '\u20ac$\u000F\u000aA\'\u0042\u0022\u005c\\"/' }), '{"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}');
  assert.equal(S.canonicalText({ '\u20ac': 1, '\r': 2, '\ufb33': 3, '1': 4, '\ud83d\ude00': 5, '\u0080': 6, '\u00f6': 7 }),
    '{"\\r":2,"1":4,"\u0080":6,"\u00f6":7,"\u20ac":1,"\ud83d\ude00":5,"\ufb33":3}');
  assert.equal(S.canonicalText([-0, 0, 1e21, 123456789012345680000]), '[0,0,1e+21,123456789012345680000]');
});
test('canonical form: refuses what has no fixed form', () => {
  const loop = {}; loop.self = loop;
  for (const bad of [NaN, Infinity, undefined, { a: undefined }, { a: new Date(0) }, { a: () => 1 }, { a: 1n }, [1, , 3], { a: '\ud800' }, new Map(), loop])
    assert.throws(() => S.canonicalText(bad), S.SealError);
});

/* ---- fingerprint ---- */
test('fingerprint: SHA-256 of "abc" is the published test vector (FIPS 180-4)', async () => {
  assert.equal(S.toHex(await S.digest('SHA-256', new TextEncoder().encode('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
test('fingerprint: the sample plan gives a fixed value, and Node\'s own hash agrees', async () => {
  const f = await S.fingerprint(plan());
  assert.equal(f.sha256, PLAN_256);
  const bytes = S.canonicalBytes(plan());
  assert.equal(f.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(f.sha512, createHash('sha512').update(bytes).digest('hex'));
  assert.equal(f.bytes, 294);
});
test('fingerprint: one changed character changes it; reordered keys do not', async () => {
  const p = plan(), q = Object.fromEntries(Object.entries(plan()).reverse()), r = { ...plan(), perGroup: 13 };
  assert.equal((await S.fingerprint(q)).sha256, (await S.fingerprint(p)).sha256);
  assert.notEqual((await S.fingerprint(r)).sha256, (await S.fingerprint(p)).sha256);
});

/* ---- request ---- */
test('request: byte for byte what OpenSSL 3.0.13 builds for the same hash (no nonce)', async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  assert.deepEqual(S.buildRequest({ hash, nonce: false, roots: false }).der, fx('openssl-no-nonce.tsq'));
});
test('request: the request that was really sent is rebuilt exactly from the record and its nonce', async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  const r = S.buildRequest({ hash, nonce: S.fromHex(NONCE.sectigo), roots: false });
  assert.deepEqual(r.der, fx('sectigo.tsq'));
  assert.equal(r.der.length, 101);   /* nothing but version, hash name, hash, nonce, certReq */
});
test('request: a fresh nonce each time, SHA-256 allowed, wrong sizes refused', async () => {
  const hash = await S.digest('SHA-512', new Uint8Array(1));
  assert.notEqual(S.toHex(S.buildRequest({ hash, roots: false }).nonce), S.toHex(S.buildRequest({ hash, roots: false }).nonce));
  assert.equal(S.buildRequest({ hash: new Uint8Array(32), alg: 'SHA-256', nonce: S.fromHex('80') }).der.length, 63);   /* 0x80 is written as 00 80, so it stays positive */
  assert.throws(() => S.buildRequest({ hash: new Uint8Array(32) }), refused('bad-hash'));
  assert.throws(() => S.buildRequest({ hash, alg: 'MD5' }), refused('bad-hash-name'));
});
test('request: OpenSSL parses a freshly built request (skipped if OpenSSL is not installed)', { skip: !openssl }, async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  const r = S.buildRequest({ hash, nonce: S.fromHex('00ff01'), roots: false });
  const dir = mkdtempSync(join(tmpdir(), 'tally-seal-')), file = join(dir, 'q.tsq');
  writeFileSync(file, r.der);
  let out; try { out = execFileSync('openssl', ['ts', '-query', '-text', '-in', file], { stdio: 'pipe' }).toString(); } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.match(out, /Version: 1/); assert.match(out, /Hash Algorithm: sha512/); assert.match(out, /Nonce: 0xFF01/); assert.match(out, /Certificate required: yes/);
});

/* ---- response ---- */
for (const [name, time, policy] of [['sectigo', '2026-11-18T17:16:41.000Z', '0.4.0.2023.1.1'], ['digicert', '2026-11-18T17:16:41.000Z', '2.16.840.1.114412.7.1']]) {
  test('response: the real ' + name + ' reply passes for the sample plan', async () => {
    const r = await S.checkStamp(plan(), fx(name + '.tsr'), { nonce: S.fromHex(NONCE[name]), roots: false });
    assert.equal(r.status, 'granted'); assert.equal(r.time, time); assert.equal(r.policy, policy);
    assert.equal(r.alg, 'SHA-512'); assert.equal(r.nonceChecked, true); assert.ok(r.certificates >= 1);
    assert.deepEqual(r.checked, S.CHECKED); assert.ok(r.checked.includes('signature') && !r.notChecked.includes('signature'));
    for (const later of ['certificate-chain', 'timestamping-purpose', 'validity-at-time', 'revocation', 'trusted-list']) assert.ok(r.notChecked.includes(later), later);
    assert.ok(r.token.length > 1000 && r.token[0] === 0x30);
  });
}
test('response: details agree with what OpenSSL reads from the same reply', async () => {
  const r = await S.checkStamp(plan(), fx('sectigo.tsr'), { nonce: S.fromHex(NONCE.sectigo), roots: false });
  assert.equal(r.serial, '7982eb6bfdfb1c4ec2a979bcffe01a42a3d02712'); assert.equal(r.accuracyMs, 1000);
});
test('response: a changed record is refused', async () => {
  for (const changed of [{ ...plan(), perGroup: 13 }, { ...plan(), title: plan().title + ' ' }, { ...plan(), extra: null }])
    await assert.rejects(S.checkStamp(changed, fx('sectigo.tsr'), { nonce: S.fromHex(NONCE.sectigo), roots: false }), refused('imprint-mismatch'));
});
test('response: a reply to a different request (nonce) is refused', async () => {
  await assert.rejects(S.checkStamp(plan(), fx('sectigo.tsr'), { nonce: S.fromHex(NONCE.digicert), roots: false }), refused('nonce-mismatch'));
});
test('response: a reply stamped with another hash algorithm is refused', async () => {
  await assert.rejects(S.readResponse(fx('sectigo.tsr'), { hash: new Uint8Array(32), alg: 'SHA-256', roots: false }), refused('imprint-mismatch'));
});
test('response: a changed time inside the reply is refused', async () => {
  const der = fx('sectigo.tsr'), at = find(der, new TextEncoder().encode('20261118171641Z'));
  assert.ok(at > 0); der[at + 3] = 0x35;   /* 2026 becomes 2025 */
  await assert.rejects(S.checkStamp(plan(), der, { nonce: S.fromHex(NONCE.sectigo), roots: false }), refused('content-mismatch'));
});
test('response: a changed fingerprint inside the reply is refused, even for the record that matches it', async () => {
  const other = { ...plan(), perGroup: 13 }, hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  const der = fx('sectigo.tsr'), at = find(der, hash);
  assert.ok(at > 0); der.set(await S.digest('SHA-512', S.canonicalBytes(other)), at);
  await assert.rejects(S.checkStamp(other, der, { nonce: S.fromHex(NONCE.sectigo), roots: false }), refused('content-mismatch'));
});
test('response: every single-byte change to the timestamp details is refused', async () => {
  const good = fx('digicert.tsr'), hash = await S.digest('SHA-512', S.canonicalBytes(plan())), at = find(good, hash);
  for (let i = at - 30; i < at + 64 + 40; i++) {   /* inside the signed details; bytes outside them need the signature check (task 2) */
    const der = good.slice(); der[i] ^= 0x01;
    await assert.rejects(S.readResponse(der, { hash, nonce: S.fromHex(NONCE.digicert), roots: false }), S.SealError, 'byte ' + i);
  }
});
test('response: refusals, cut-short and padded replies are refused', async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan())), good = fx('sectigo.tsr');
  await assert.rejects(S.readResponse(S.fromHex('30053003020102'), { hash, roots: false }), refused('refused'));
  await assert.rejects(S.readResponse(S.fromHex('30053003020100'), { hash, roots: false }), refused('no-token'));
  await assert.rejects(S.readResponse(good.slice(0, good.length - 1), { hash, roots: false }), refused('bad-der'));
  await assert.rejects(S.readResponse(Uint8Array.from([...good, 0]), { hash, roots: false }), refused('bad-der'));
  await assert.rejects(S.readResponse(new Uint8Array(0), { hash, roots: false }), refused('bad-der'));
  await assert.rejects(S.readResponse(S.fromHex('3080'), { hash, roots: false }), refused('bad-der'));
  await assert.rejects(S.readResponse(good, {}), refused('bad-hash'));
  await assert.rejects(S.readResponse(new Uint8Array((1 << 20) + 1), { hash, roots: false }), refused('bad-reply'));
});
test('response: random bytes never pass and never throw anything but SealError', async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan())), good = fx('sectigo.tsr');
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 300; n++) {
    const der = good.slice(); for (let k = 0; k < 3; k++) der[Math.floor(rnd() * 400)] = Math.floor(rnd() * 256);
    try { await S.readResponse(der, { hash, nonce: S.fromHex(NONCE.sectigo), roots: false }); }
    catch (e) { assert.ok(e instanceof S.SealError, 'run ' + n + ': ' + e); }
  }
});

/* ---- signature and signer's certificate (task 2) ---- */
const lastFind = (hay, needle) => { let at = -1, from = 0; for (;;) { const i = find(hay.subarray(from), needle); if (i < 0) return at; at = from + i; from = at + 1; } };
const SIGNING_TIME = S.fromHex('06092a864886f70d010905'), CONTENT_TYPE = S.fromHex('06092a864886f70d010903');
const cases = { sectigo: ['RSA-4096', 'SHA-384', 'ess-v1-sha1'], digicert: ['RSA-4096', 'SHA-512', 'ess-v2'], 'local-ecdsa': ['ECDSA P-256', 'SHA-256', 'ess-v2'] };
const nonceOf = name => NONCE[name] ? S.fromHex(NONCE[name]) : false;
for (const [name, [key, hash, link]] of Object.entries(cases)) {
  test('signature: the ' + name + ' reply is signed by the certificate inside it', async () => {
    const der = fx(name + '.tsr'), r = await S.checkStamp(plan(), der, { nonce: nonceOf(name), roots: false });
    assert.deepEqual([r.signer.key, r.signer.hash, r.signer.link], [key, hash, link]);
    assert.ok(find(der, r.signer.certificate) > 0);
  });
  test('signature: ' + name + ' with one changed byte in the signed attributes, the signature or the certificate is refused', async () => {
    const good = fx(name + '.tsr'), opts = { nonce: nonceOf(name), roots: false }, r = await S.checkStamp(plan(), good, opts);
    let der = good.slice(); der[lastFind(der, SIGNING_TIME) + 20] ^= 0x01;   /* a digit of the signing time, inside the signed attributes */
    await assert.rejects(S.checkStamp(plan(), der, opts), refused('bad-signature'));
    der = good.slice(); der[der.length - 1] ^= 0x01;                         /* the last byte of the signature */
    await assert.rejects(S.checkStamp(plan(), der, opts), refused('bad-signature'));
    der = good.slice(); der[find(der, r.signer.certificate) + 60] ^= 0x01;   /* inside the signer's certificate */
    await assert.rejects(S.checkStamp(plan(), der, opts), refused('signer-mismatch'));
  });
}
test('signature: a changed byte in the signed content is refused (both real replies)', async () => {
  for (const name of ['sectigo', 'digicert']) {
    const der = fx(name + '.tsr'), hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
    der[find(der, hash) + 70] ^= 0x01;   /* just after the fingerprint: the serial number */
    await assert.rejects(S.checkStamp(plan(), der, { nonce: nonceOf(name), roots: false }), refused('content-mismatch'));
  }
});
test('signature: a swapped certificate is refused, even one with the same key, issuer and serial number', async () => {
  const good = fx('local-ecdsa.tsr'), other = fx('local-ecdsa-other-cert.der'), r = await S.checkStamp(plan(), good, { roots: false });
  assert.equal(other.length, r.signer.certificate.length);
  const der = good.slice(); der.set(other, find(der, r.signer.certificate));
  await assert.rejects(S.checkStamp(plan(), der, { roots: false }), refused('signer-mismatch'));
});
test('signature: every single-byte change to the signed details, the signer part or the signer\'s certificate is refused', async () => {
  for (const name of ['local-ecdsa', 'sectigo']) {
    const good = fx(name + '.tsr'), opts = { nonce: nonceOf(name), roots: false }, r = await S.checkStamp(plan(), good, opts);
    const hash = await S.digest('SHA-512', S.canonicalBytes(plan())), cert = find(good, r.signer.certificate);
    const spots = [];
    for (let i = find(good, hash) - 30; i < find(good, hash) + 104; i++) spots.push(i);
    for (let i = cert; i < cert + r.signer.certificate.length; i++) spots.push(i);
    for (let i = lastFind(good, CONTENT_TYPE) - 4; i < good.length; i++) spots.push(i);
    for (const i of spots) {
      const der = good.slice(); der[i] ^= 0x01;
      await assert.rejects(S.checkStamp(plan(), der, opts), S.SealError, name + ' byte ' + i);
    }
  }
});
test('signature: a reply without the signer\'s certificate, or without the signed link to it, is refused', async () => {
  /* change the name of the signing-certificate attribute(s) so the link is missing; the signature no longer matters, the link is asked for first */
  const der = fx('local-ecdsa.tsr'), at = lastFind(der, S.fromHex('060b2a864886f70d010910022f'));
  assert.ok(at > 0); der[at + 12] = 0x30;
  await assert.rejects(S.checkStamp(plan(), der, { roots: false }), refused('no-signer-link'));
  const noCert = fx('local-ecdsa.tsr'), r = await S.checkStamp(plan(), noCert, { roots: false });
  /* turn the certificate set [0] into a CRL set [1]: the token then carries no certificate */
  const ca = find(noCert, r.signer.certificate); let set = -1;
  for (let i = ca - 1; i > ca - 700; i--) if (noCert[i] === 0xa0 && noCert[i + 1] === 0x82) { set = i; break; }
  assert.ok(set > 0); noCert[set] = 0xa1;
  await assert.rejects(S.checkStamp(plan(), noCert, { roots: false }), refused('no-certificate'));
});
test('signature, second route: OpenSSL agrees (skipped if OpenSSL is not installed)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tally-seal-'));
  const run = args => { try { execFileSync('openssl', args, { stdio: 'pipe' }); return true; } catch { return false; } };
  try {
    for (const name of ['sectigo', 'digicert']) {   /* cms -verify -noverify: the signature and digests only, no chain, as this module */
      const r = await S.checkStamp(plan(), fx(name + '.tsr'), { nonce: nonceOf(name), roots: false });
      const tok = join(dir, name + '.tok'), bad = join(dir, name + '.bad'), out = join(dir, name + '.out');
      writeFileSync(tok, r.token); const changed = r.token.slice(); changed[changed.length - 1] ^= 0x01; writeFileSync(bad, changed);
      assert.equal(run(['cms', '-verify', '-noverify', '-inform', 'DER', '-in', tok, '-binary', '-out', out]), true, name);
      assert.equal(run(['cms', '-verify', '-noverify', '-inform', 'DER', '-in', bad, '-binary', '-out', out]), false, name + ' changed');
    }
    /* the local ECDSA reply: OpenSSL's full timestamp check against the test CA it was made with */
    const f = n => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
    const ca = join(dir, 'ca.pem');   /* the test authority is kept as DER (the repository ignores .pem files); OpenSSL wants PEM here */
    writeFileSync(ca, '-----BEGIN CERTIFICATE-----\n' + Buffer.from(fx('local-ecdsa-ca.der')).toString('base64').replace(/(.{64})/g, '$1\n') + '\n-----END CERTIFICATE-----\n');
    assert.equal(run(['ts', '-verify', '-in', f('local-ecdsa.tsr'), '-queryfile', f('openssl-no-nonce.tsq'), '-CAfile', ca]), true);
    assert.equal(run(['ts', '-verify', '-in', f('sectigo.tsr'), '-queryfile', f('openssl-no-nonce.tsq'), '-CAfile', ca]), false);   /* the route can say no */
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/* ---- from the security review of task 1 (checks/) ---- */
test('review note 1: a length written in a longer form than needed is refused', async () => {
  const good = fx('sectigo.tsr'), hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  assert.deepEqual([good[0], good[1]], [0x30, 0x82]);
  const der = Uint8Array.from([0x30, 0x83, 0x00, ...good.subarray(2)]);
  await assert.rejects(S.readResponse(der, { hash, roots: false }), refused('bad-der'));
  await assert.rejects(S.readResponse(S.fromHex('308105300302010 2'.replace(' ', '')), { hash, roots: false }), refused('bad-der'));
});
test('review notes 5 and 7: a nonce that is not bytes, and an inherited hash name, give a SealError', async () => {
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  await assert.rejects(S.readResponse(fx('sectigo.tsr'), { hash, nonce: NONCE.sectigo, roots: false }), refused('bad-nonce'));
  await assert.rejects(S.readResponse(fx('sectigo.tsr'), { hash, nonce: [1, 2], roots: false }), refused('bad-nonce'));
  await assert.rejects(S.digest('constructor', new Uint8Array(1)), refused('bad-hash-name'));
  await assert.rejects(S.digest('__proto__', new Uint8Array(1)), refused('bad-hash-name'));
});

/* ---- record ID and installation code (Daniel, 18 November 2026) ---- */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/* Second route for the record code: the first 5 bytes as one number, written in base 32 by BigInt, then mapped. */
const codeByBigInt = hex => BigInt('0x' + hex.slice(0, 10)).toString(32).padStart(8, '0').split('').map(d => CROCKFORD[parseInt(d, 32)]).join('');
const CODE = 'DNHFEC3D';   /* the sample plan's form 1 code: 6d62f7306d... */
/* Second routes for form 2: the first 130 bits as one BigInt, written in base 32; the check character by Luhn mod 32
   written from the left with the doubling parity worked out from the length. */
const longByBigInt = hex => (BigInt('0x' + hex.slice(0, 34)) >> 6n).toString(32).padStart(26, '0').split('').map(d => CROCKFORD[parseInt(d, 32)]).join('');
const luhn32 = s => { let sum = 0; for (let i = 0; i < s.length; i++) { const dbl = (s.length - i) % 2 === 1; let v = CROCKFORD.indexOf(s[i]) * (dbl ? 2 : 1); sum += (v >> 5) + (v & 31); } return CROCKFORD[(32 - sum % 32) % 32]; };
const LONG = longByBigInt(PLAN_256);
const longId = (day, serial, code) => 'TLY-' + day.replace(/-/g, '') + '-' + String(serial).padStart(4, '0') + '-' + (code + luhn32(day.replace(/-/g, '') + serial + code)).match(/.{1,5}/g).join('-');
test('record ID form 1 (version 1 files, read only): date, serial and an 8-character code', () => {
  assert.equal(S.recordId('2026-11-18', 1, CODE), 'TLY-20261118-0001-' + CODE);
  assert.equal(S.recordId(new Date('2026-11-18T23:59:59Z'), 42, CODE), 'TLY-20261118-0042-' + CODE);
  assert.equal(S.recordId('2026-11-18', 12345, CODE), 'TLY-20261118-12345-' + CODE);
  assert.deepEqual(S.parseRecordId('TLY-20261118-0042-' + CODE), { date: '2026-11-18', serial: 42, code: CODE, form: 1 });
  for (const bad of ['TLY-20261318-0001-' + CODE, 'TLY-20261118-1-' + CODE, 'tly-20261118-0001-' + CODE, 'TLY-20261118-0000-' + CODE,
    'TLY-20261118-00012-' + CODE, 'TLY-20261118-0001', 'TLY-20261118-0001-DNHFEC3', 'TLY-20261118-0001-DNHFEC3DD',
    'TLY-20261118-0001-dnhfec3d', 'TLY-20261118-0001-DNHFEC3I', 'TLY-20261118-0001-DNHFEC3O', ' TLY-20261118-0001-' + CODE, '', null]) assert.equal(S.parseRecordId(bad), null, bad);
  assert.throws(() => S.recordId('2026-02-30', 1, CODE), refused('bad-date'));
  assert.throws(() => S.recordId('18/11/2026', 1, CODE), refused('bad-date'));
  assert.throws(() => S.recordId('2026-11-18', 0, CODE), refused('bad-serial'));
  assert.throws(() => S.recordId('2026-11-18', 1.5, CODE), refused('bad-serial'));
  for (const c of [undefined, '', 'DNHFEC3', 'DNHFEC3U', 'dnhfec3d', 12345678, LONG.slice(1), LONG + 'A']) assert.throws(() => S.recordId('2026-11-18', 1, c), refused('bad-code'));
});
test('record ID form 2: 130-bit code and a check character, in groups of five; two routes agree', () => {
  assert.equal(S.CODE_LENGTH, 26);
  assert.equal(S.recordCode(PLAN_256), LONG);
  assert.equal(S.recordCode(PLAN_256, 8), CODE);
  const id = S.recordId('2026-11-18', 1, LONG);
  assert.equal(id, longId('2026-11-18', 1, LONG));
  assert.match(id, /^TLY-20261118-0001-(?:[0-9A-HJKMNP-TV-Z]{5}-){5}[0-9A-HJKMNP-TV-Z]{2}$/);
  assert.deepEqual(S.parseRecordId(id), { date: '2026-11-18', serial: 1, code: LONG, form: 2 });
  assert.equal(S.recordId('2026-11-18', 123456, LONG), longId('2026-11-18', 123456, LONG));
  /* every single wrong character, anywhere in the code or check, is refused */
  const head = id.slice(0, 18), tail = id.slice(18);
  let singles = 0;
  for (let i = 0; i < tail.length; i++) {
    if (tail[i] === '-') continue;
    for (const ch of CROCKFORD) if (ch !== tail[i]) { assert.equal(S.parseRecordId(head + tail.slice(0, i) + ch + tail.slice(i + 1)), null); singles++; }
  }
  assert.equal(singles, 27 * 31);
  /* date and serial are covered too */
  assert.equal(S.parseRecordId(id.replace('20261118', '20261119')), null);
  assert.equal(S.parseRecordId(id.replace('-0001-', '-0002-')), null);
  for (const bad of [id.toLowerCase(), id.replace(/-/g, ''), id + 'A', id.slice(0, -1)]) assert.equal(S.parseRecordId(bad), null, bad);
});
test('normaliseRecordId: what a person types from paper is read back; a typo is refused', () => {
  const id = S.recordId('2026-11-18', 3, LONG);
  assert.equal(S.normaliseRecordId(id), id);
  assert.equal(S.normaliseRecordId('  ' + id.toLowerCase().replace(/-/g, ' ') + ' '), id);
  assert.equal(S.normaliseRecordId(id.replace(/-/g, '')), id);
  const withAliases = id.replace(/0/g, 'O').replace(/1/g, 'l');
  assert.equal(S.normaliseRecordId(withAliases), id);
  const i = id.length - 4, typo = id.slice(0, i) + (id[i] === 'A' ? 'B' : 'A') + id.slice(i + 1);
  assert.equal(S.normaliseRecordId(typo), null);
  for (const bad of ['', 'TLY', 'TLY-20261118-0001-' + CODE, null, 42, 'X'.repeat(500)]) assert.equal(S.normaliseRecordId(bad), null);
});
test('record code: the same record gives the same code; date and serial must be the record\'s own', async () => {
  assert.equal(S.recordCode(S.fromHex(PLAN_256)), LONG);
  assert.equal(codeByBigInt(PLAN_256), CODE);
  const p = plan(), reordered = Object.fromEntries(Object.entries(p).reverse());
  const id = await S.recordIdFor(p, '2026-11-18', 7);
  assert.equal(id, S.recordId('2026-11-18', 7, LONG));
  assert.equal(await S.recordIdFor(reordered, '2026-11-18', 7), id);
  assert.equal(await S.checkRecordId(id, p), true);
  assert.equal(await S.checkRecordId('TLY-20261118-0007-' + CODE, p), true);   /* form 1 still checks */
  const dated = { ...p, date: '2026-11-18', serial: 7 };
  const did = await S.recordIdFor(dated, '2026-11-18', 7);
  assert.equal(await S.checkRecordId(did, dated), true);
  assert.equal(await S.checkRecordId(S.recordId('2026-11-19', 7, S.parseRecordId(did).code), dated), false);   /* another date */
  assert.equal(await S.checkRecordId(S.recordId('2026-11-18', 8, S.parseRecordId(did).code), dated), false);   /* another serial */
  for (const bad of [undefined, 'zz', '00'.repeat(31), '00'.repeat(33), new Uint8Array(31), [1, 2]]) assert.throws(() => S.recordCode(bad), e => e instanceof S.SealError);
  assert.throws(() => S.recordCode(PLAN_256, 10), refused('bad-code'));
});
test('record code: different records differ; length and alphabet; second routes agree on 2000 hashes', async () => {
  const p = plan(), q = structuredClone(p); q.title = (q.title || '') + '.';
  const a = await S.recordIdFor(p, '2026-11-18', 1), b = await S.recordIdFor(q, '2026-11-18', 1);
  assert.notEqual(a, b);
  assert.equal(await S.checkRecordId(a, q), false);
  assert.equal(await S.checkRecordId('TLY-20261118-0001', p), false);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const hex = S.toHex(new Uint8Array(createHash('sha256').update('record ' + i).digest()));
    const c = S.recordCode(hex);
    assert.match(c, /^[0-9A-HJKMNP-TV-Z]{26}$/);
    assert.equal(c, longByBigInt(hex));
    assert.equal(S.recordCode(hex, 8), codeByBigInt(hex));
    assert.equal(S.recordId('2026-11-18', i + 1, c), longId('2026-11-18', i + 1, c));
    seen.add(c);
  }
  assert.equal(seen.size, 2000);
  assert.equal(S.recordCode('00'.repeat(32)), '0'.repeat(26));
  assert.equal(S.recordCode('ff'.repeat(32)), 'Z'.repeat(26));
});
test('installation code: 24 characters of the same alphabet, random, and takes no input', () => {
  assert.equal(S.newInstallationCode.length, 0);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const c = S.newInstallationCode('Daniel', { host: 'my-pc' });   /* arguments are ignored: nothing personal can go in */
    assert.match(c, /^[0-9A-HJKMNP-TV-Z]{24}$/);
    assert.ok(S.isInstallationCode(c));
    seen.add(c);
  }
  assert.equal(seen.size, 1000);
  for (const bad of ['', 'DNHFEC3D', 'I'.repeat(24), '0'.repeat(23), '0'.repeat(25), 'a'.repeat(24), null, 42]) assert.equal(S.isInstallationCode(bad), false);
});
test('two seals: the same content from two installations gets two record IDs; the same installation, the same ID', async () => {
  const content = plan(), one = S.newInstallationCode(), two = S.newInstallationCode();
  const id1 = await S.recordIdFor({ installation: one, content }, '2026-11-18', 1);
  const id2 = await S.recordIdFor({ installation: two, content }, '2026-11-18', 1);
  assert.notEqual(id1, id2);
  assert.equal(await S.recordIdFor({ content, installation: one }, '2026-11-18', 1), id1);
});
