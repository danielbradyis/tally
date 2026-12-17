/* Tests for the chain to a trusted root (seal task 4). Run from tally/seal:  node --test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as F from './forge.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const plan = () => JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8'));
const NONCE = { sectigo: '619e4f24e9559e53', digicert: '3798a8ed528389c8' };
const refused = code => e => { if (e instanceof S.SealError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || e.message)); };
let openssl = false; try { execFileSync('openssl', ['version'], { stdio: 'pipe' }); openssl = true; } catch { /* skipped */ }
const T = new Date(Date.UTC(2026, 10, 18, 12, 0, 0));
const planHash = () => S.digest('SHA-512', S.canonicalBytes(plan()));
/* the trusted roots, taken from the tokens' own chains (README, "Trust"): by common name */
const fromToken = (file, cn) => { const c = S.certificatesIn(fx(file)).find(x => x.subject === cn); assert.ok(c, cn); return c.der; };
const SECTIGO_ROOT = () => fromToken('sectigo.tsr', 'Sectigo Qualified Time Stamping CA R35');
const DIGICERT_ROOT = () => fromToken('digicert.tsr', 'DigiCert Trusted Root G4');
const OS_G4 = '/etc/ssl/certs/DigiCert_Trusted_Root_G4.pem';
const pemToDer = pem => new Uint8Array(Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64'));
async function stamp(auth, extra = {}) {   /* a reply from a made-up authority, carrying signer and intermediate */
  return F.token({ hash: await planHash(), signerCert: auth.signer, signerKeys: auth.signerKeys, certs: [auth.signer.der, auth.inter.der], time: T, ...extra });
}
const check = (der, roots) => S.checkStamp(plan(), der, { roots });

/* ---- the two real tokens ---- */
test('real tokens: Sectigo and DigiCert verify against their roots, taken from their own chains', async () => {
  const s = await S.checkStamp(plan(), fx('sectigo.tsr'), { nonce: S.fromHex(NONCE.sectigo), roots: [SECTIGO_ROOT()] });
  assert.equal(s.trusted, true); assert.equal(s.chain.length, 2); assert.equal(s.anchorIndex, 0);
  const d = await S.checkStamp(plan(), fx('digicert.tsr'), { nonce: S.fromHex(NONCE.digicert), roots: [SECTIGO_ROOT(), DIGICERT_ROOT()] });
  assert.equal(d.trusted, true); assert.equal(d.chain.length, 3); assert.equal(d.anchorIndex, 1);
  for (const r of [s, d]) {
    for (const c of S.CHAIN_CHECKED) assert.ok(r.checked.includes(c) && !r.notChecked.includes(c), c);
    assert.deepEqual(r.notChecked, ['revocation', 'trusted-list', 'policy']);
  }
});
test('real token: DigiCert verifies against the self-signed G4 root in the operating system store (skipped if absent)', { skip: !existsSync(OS_G4) }, async () => {
  const root = pemToDer(readFileSync(OS_G4, 'utf8'));
  const r = await S.checkStamp(plan(), fx('digicert.tsr'), { nonce: S.fromHex(NONCE.digicert), roots: [root] });
  assert.equal(r.trusted, true); assert.deepEqual(r.chain[2], root);
});
test('real tokens: refused with the other\'s root, and with no roots given', async () => {
  await assert.rejects(S.checkStamp(plan(), fx('sectigo.tsr'), { roots: [DIGICERT_ROOT()] }), refused('untrusted'));
  await assert.rejects(S.checkStamp(plan(), fx('digicert.tsr'), { roots: [SECTIGO_ROOT()] }), refused('untrusted'));
  for (const roots of [undefined, null, [], 'x', [[1, 2]]])
    await assert.rejects(S.checkStamp(plan(), fx('sectigo.tsr'), { roots }), refused('no-trust-anchors'));
  for (const bad of [new Uint8Array(0), Uint8Array.of(0x30, 0)]) await assert.rejects(S.checkStamp(plan(), fx('sectigo.tsr'), { roots: [bad] }), refused('bad-trust-anchor'));
  const r = await S.checkStamp(plan(), fx('sectigo.tsr'), { roots: false });
  assert.equal(r.trusted, false); assert.equal(r.chain, null);
  for (const c of S.CHAIN_CHECKED) assert.ok(r.notChecked.includes(c) && !r.checked.includes(c), c);
});
test('real tokens: OpenSSL (openssl ts -verify -CAfile) agrees on both (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'seal-')), hash = S.toHex(await planHash());
  const times = {};
  for (const n of ['sectigo', 'digicert']) times[n + '.tsr'] = (await S.checkStamp(plan(), fx(n + '.tsr'), { nonce: S.fromHex(NONCE[n]), roots: false })).timeMs;
  try {
    const run = (file, rootDer, partial) => {
      writeFileSync(join(dir, 'r.der'), rootDer);
      execFileSync('openssl', ['x509', '-inform', 'DER', '-in', join(dir, 'r.der'), '-out', join(dir, 'r.pem')]);
      /* at the token's own time, as Tally checks, so the result does not change when a certificate expires (18 November 2026) */
      const at = String(Math.floor(times[file] / 1000));
      const args = ['ts', '-verify', '-digest', hash, '-in', fileURLToPath(new URL('./fixtures/' + file, import.meta.url)), '-CAfile', join(dir, 'r.pem'), '-attime', at];
      try { return execFileSync('openssl', partial ? [...args, '-partial_chain'] : args, { stdio: 'pipe' }).toString().includes('Verification: OK'); } catch { return false; }
    };
    assert.equal(run('sectigo.tsr', SECTIGO_ROOT(), true), true);       /* R35 is not self-signed, so OpenSSL needs -partial_chain */
    assert.equal(run('digicert.tsr', DIGICERT_ROOT(), true), true);     /* the token's G4 is the copy cross-signed by an older root */
    if (existsSync(OS_G4)) assert.equal(run('digicert.tsr', pemToDer(readFileSync(OS_G4, 'utf8')), false), true);
    assert.equal(run('sectigo.tsr', DIGICERT_ROOT(), true), false);
    assert.equal(run('digicert.tsr', SECTIGO_ROOT(), true), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/* ---- made-up authorities ---- */
test('made-up authority: refused unless its root is passed in as trusted', async () => {
  const a = await F.authority(), der = await stamp(a);
  await assert.rejects(check(der, [SECTIGO_ROOT(), DIGICERT_ROOT()]), refused('untrusted'));
  const r = await check(der, [SECTIGO_ROOT(), a.root.der]);
  assert.equal(r.trusted, true); assert.equal(r.anchorIndex, 1); assert.equal(r.chain.length, 3);
  /* the old local fixture, signed by its own test authority */
  await assert.rejects(check(fx('local-ecdsa.tsr'), [SECTIGO_ROOT()]), refused('untrusted'));
  assert.equal((await check(fx('local-ecdsa.tsr'), [fx('local-ecdsa-ca.der')])).trusted, true);
  /* the signer's own certificate may be the trusted one (a trusted list can name it directly) */
  assert.equal((await check(der, [a.signer.der])).chain.length, 1);
});
test('validity at the stated time: an expired or not-yet-valid certificate anywhere in the chain is refused', async () => {
  const past = new Date(Date.UTC(2026, 0, 1)), soon = new Date(Date.UTC(2027, 0, 1));
  for (const where of ['signer', 'inter', 'root']) {
    for (const dates of [{ notAfter: past }, { notBefore: soon }]) {
      const a = await F.authority({ [where]: dates });
      await assert.rejects(check(await stamp(a), [a.root.der]), refused('not-valid-at-time'), where);
    }
  }
});
test('timestamping purpose: missing, not critical, mixed with another purpose, or the wrong key usage, is refused', async () => {
  const cases = [
    [F.bc(false), F.ku(F.KU_SIGN)],
    [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING], false)],
    [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING, '1.3.6.1.5.5.7.3.3'])],
    [F.bc(false), F.ku(F.KU_SIGN), F.eku(['1.3.6.1.5.5.7.3.3'])],
    [F.bc(false), F.ku(F.KU_CERT_SIGN), F.eku([F.TIMESTAMPING])],
  ];
  for (const exts of cases) {
    const a = await F.authority({ signer: { exts } });
    await assert.rejects(check(await stamp(a), [a.root.der]), refused('not-for-timestamping'));
  }
  /* an authority limited to other purposes may not issue a timestamping certificate */
  const b = await F.authority({ inter: { exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN), F.eku(['1.3.6.1.5.5.7.3.1'])] } });
  await assert.rejects(check(await stamp(b), [b.root.der]), refused('not-for-timestamping'));
});
test('broken link: an intermediate not signed by the root it names, or missing, is refused', async () => {
  const a = await F.authority(), other = await F.newKey();
  const forgedInter = await F.cert({ subject: 'Test intermediate (made up)', issuer: 'Test root (made up)', serial: 2, keys: a.interKeys, signer: other.privateKey, exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN)] });
  await assert.rejects(check(await stamp(a, { certs: [a.signer.der, forgedInter.der] }), [a.root.der]), refused('chain-broken'));
  await assert.rejects(check(await stamp(a, { certs: [a.signer.der] }), [a.root.der]), refused('untrusted'));
  /* a root with the right name but another key */
  const fakeRoot = await F.cert({ subject: 'Test root (made up)', issuer: 'Test root (made up)', keys: other, signer: other.privateKey, exts: [F.bc(true), F.ku(F.KU_CERT_SIGN)] });
  await assert.rejects(check(await stamp(a), [fakeRoot.der]), refused('chain-broken'));
});
test('issuers: not a CA, no basic constraints, no certificate-signing use, or past their path length, are refused', async () => {
  for (const [exts, code] of [
    [[F.bc(false), F.ku(F.KU_CERT_SIGN)], 'not-a-ca'],
    [[F.ku(F.KU_CERT_SIGN)], 'not-a-ca'],
    [[F.bc(true, 0), F.ku(F.KU_SIGN)], 'not-a-ca'],
  ]) {
    const a = await F.authority({ inter: { exts } });
    await assert.rejects(check(await stamp(a), [a.root.der]), refused(code));
  }
  /* root with path length 0 cannot have an intermediate below it */
  const b = await F.authority({ root: { exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN)] } });
  await assert.rejects(check(await stamp(b), [b.root.der]), refused('path-too-long'));
  /* a non-CA root is refused too */
  const c = await F.authority({ root: { exts: [F.bc(false), F.ku(F.KU_CERT_SIGN)] } });
  await assert.rejects(check(await stamp(c), [c.root.der]), refused('not-a-ca'));
});
test('an unknown critical extension anywhere in the chain is refused', async () => {
  const odd = F.rawExt('1.2.3.4.5.6', true, Uint8Array.of(0x05, 0x00));
  for (const where of ['signer', 'inter']) {
    const base = where === 'signer' ? [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING])] : [F.bc(true, 0), F.ku(F.KU_CERT_SIGN)];
    const a = await F.authority({ [where]: { exts: [...base, odd] } });
    await assert.rejects(check(await stamp(a), [a.root.der]), refused('unsupported-critical-extension'), where);
  }
  /* the same extension not marked critical is fine */
  const b = await F.authority({ signer: { exts: [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING]), F.rawExt('1.2.3.4.5.6', false, Uint8Array.of(0x05, 0x00))] } });
  assert.equal((await check(await stamp(b), [b.root.der])).trusted, true);
});
test('weak keys: RSA exponent 3 on the signer, RSA 1024 on the intermediate, are refused; RSA 2048 with 65537 passes', async () => {
  const e3 = await F.newKey({ kind: 'RSA', exponent: Uint8Array.of(3) });
  const a = await F.authority({ signerKeys: e3 });
  await assert.rejects(check(await stamp(a), [a.root.der]), refused('weak-key'));
  await assert.rejects(check(await stamp(a), false), refused('weak-key'));   /* the token's own signature check refuses it too */
  const k1024 = await F.newKey({ kind: 'RSA', bits: 1024 });
  const b = await F.authority({ interKeys: k1024 });
  await assert.rejects(check(await stamp(b), [b.root.der]), refused('weak-key'));
  const c = await F.authority({ signerKeys: await F.newKey({ kind: 'RSA' }), interKeys: await F.newKey({ kind: 'RSA' }) });
  assert.equal((await check(await stamp(c), [c.root.der])).signer.key, 'RSA-2048');
});
test('non-minimal ECDSA numbers are refused, in the token and in a certificate', async () => {
  const a = await F.authority();
  await assert.rejects(check(await stamp(a, { padR: true }), [a.root.der]), refused('bad-signature'));
  await assert.rejects(check(await stamp(a, { padR: true }), false), refused('bad-signature'));
  const inter = await F.cert({ subject: 'Test intermediate (made up)', issuer: 'Test root (made up)', serial: 2, keys: a.interKeys, signer: a.rootKeys.privateKey, exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN)], padR: true });
  await assert.rejects(check(await stamp(a, { certs: [a.signer.der, inter.der] }), [a.root.der]), refused('bad-signature'));
});
test('a made-up chain: OpenSSL agrees on the good one and on each refusal (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'seal-')), hash = S.toHex(await planHash());
  const ossl = (der, root) => {
    writeFileSync(join(dir, 't.tsr'), der); writeFileSync(join(dir, 'r.der'), root);
    execFileSync('openssl', ['x509', '-inform', 'DER', '-in', join(dir, 'r.der'), '-out', join(dir, 'r.pem')]);
    try { return execFileSync('openssl', ['ts', '-verify', '-digest', hash, '-in', join(dir, 't.tsr'), '-CAfile', join(dir, 'r.pem'), '-attime', String(T.getTime() / 1000)], { stdio: 'pipe' }).toString().includes('Verification: OK'); }
    catch { return false; }
  };
  try {
    const good = await F.authority();
    assert.equal(ossl(await stamp(good), good.root.der), true);
    const bad = [
      await F.authority({ signer: { notAfter: new Date(Date.UTC(2026, 0, 1)) } }),
      await F.authority({ signer: { exts: [F.bc(false), F.ku(F.KU_SIGN)] } }),
      await F.authority({ inter: { exts: [F.bc(false), F.ku(F.KU_CERT_SIGN)] } }),
      await F.authority({ root: { exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN)] } }),
    ];
    for (const a of bad) {
      const der = await stamp(a);
      assert.equal(ossl(der, a.root.der), false);
      await assert.rejects(check(der, [a.root.der]), S.SealError);
    }
    const other = await F.authority();
    assert.equal(ossl(await stamp(good), other.root.der), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('certificatesIn: lists the carried certificates with their names and dates, and refuses what is not a reply', () => {
  const c = S.certificatesIn(fx('digicert.tsr'));
  assert.deepEqual(c.map(x => x.subject), ['DigiCert SHA512 RSA4096 Timestamp Responder 2026 1', 'DigiCert Trusted G4 TimeStamping RSA4096 SHA256 2025 CA1', 'DigiCert Trusted Root G4']);
  assert.equal(c[0].notAfter, '2037-11-04T23:59:59.000Z');
  assert.throws(() => S.certificatesIn('x'), refused('bad-bytes'));
  assert.throws(() => S.certificatesIn(Uint8Array.of(0x30, 0)), S.SealError);
});
