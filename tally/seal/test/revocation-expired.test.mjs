/* Tally seal: revocation of a certificate that has since expired. A CRL's ExpiredCertsOnCRL (X.509, 2.5.29.60) or an
   OCSP answer's archiveCutoff (RFC 6960 4.4.4) at or before the certificate's notAfter lets its status be decided;
   without one, or with one after notAfter, line 12 stays "not checked"; a malformed one makes the item unreadable.
   Certificates, CRLs and OCSP answers are made here with forge.mjs (OpenSSL 3.0 cannot write archiveCutoff).
   Run: node --test test/revocation-expired.test.mjs. MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as S from '../seal.mjs';
import * as V from '../revocation.mjs';
import * as F from './forge.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const WORDS = JSON.parse(readFileSync(here('../words.json'), 'utf8'));
const tr = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING{' + n + '}')));
const RECORD = JSON.parse(readFileSync(here('./fixtures/revocation/record.json'), 'utf8'));
const lineOf = (r, n) => r.lines.find(l => l.n === n);
const refused = code => e => { if (e instanceof S.SealError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || e.message)); };

const enc = new TextEncoder();
const pad = n => String(n).padStart(2, '0');
const timeText = ms => { const d = new Date(ms); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()); };
const gen = ms => F.tlv(0x18, enc.encode(timeText(ms) + 'Z'));
const aia = url => F.rawExt('1.3.6.1.5.5.7.1.1', false, F.seq(F.seq(F.oid('1.3.6.1.5.5.7.48.1'), F.tlv(0x86, enc.encode(url)))));
const crldp = url => F.rawExt('2.5.29.31', false, F.seq(F.seq(F.tlv(0xa0, F.tlv(0xa0, F.tlv(0x86, enc.encode(url)))))));
const sha1 = async b => new Uint8Array(await crypto.subtle.digest('SHA-1', b));
const { parseCert, readNode, kids, val } = S.internals;
const keyBits = spki => val(spki, kids(spki, readNode(spki, 0, spki.length, 0))[1]).subarray(1);
const REASON_CODE = { keyCompromise: 1, superseded: 4 };
const ECDSA = () => F.seq(F.oid('1.2.840.10045.4.3.2'));

const STAMP = Date.parse('2026-11-18T12:00:00Z'), EXPIRY = Date.parse('2026-11-20T00:00:00Z'), NOW = Date.parse('2026-11-25T00:00:00Z');
const HOUR = 3600e3, DAY = 24 * HOUR, NAME = 'Expired test signer (made up)';
const ECOC = '2.5.29.60', CUTOFF = '1.3.6.1.5.5.7.48.1.6';
/* an extension whose value is a GeneralizedTime (or any bytes given) */
const dateExt = (id, ms, o = {}) => {
  const value = o.value || gen(ms);
  const flag = o.critical === true ? [F.tlv(0x01, Uint8Array.of(0xff))] : o.critical === false ? [F.tlv(0x01, Uint8Array.of(0))] : [];
  return F.seq(F.oid(id), ...flag, F.tlv(0x04, value));
};

/* a CRL by the intermediate: o { thisUpdate, nextUpdate, revoked: [{ serial, at, reason }], exts: [extension DER] } */
async function crl(a, o) {
  const entries = (o.revoked || []).map(r => F.seq(r.serial, gen(r.at), ...(r.reason ? [F.seq(F.seq(F.oid('2.5.29.21'), F.tlv(0x04, F.tlv(0x0a, Uint8Array.of(REASON_CODE[r.reason])))))] : [])));
  const tbs = F.seq(F.int(1), ECDSA(), parseCert(a.inter.der.slice()).subject, gen(o.thisUpdate), gen(o.nextUpdate),
    ...(entries.length ? [F.seq(...entries)] : []), ...(o.exts && o.exts.length ? [F.tlv(0xa0, F.seq(...o.exts))] : []));
  return F.seq(tbs, ECDSA(), F.tlv(0x03, Uint8Array.of(0), await F.sign(a.interKeys.privateKey, tbs)));
}
async function certId(certDer, issuerDer) {
  const c = parseCert(certDer.slice()), i = parseCert(issuerDer.slice());
  return F.seq(F.seq(F.oid('1.3.14.3.2.26'), F.tlv(0x05)), F.tlv(0x04, await sha1(c.issuer)), F.tlv(0x04, await sha1(keyBits(i.spki))), c.serial);
}
/* an OCSP answer signed by the issuer: o { state, revokedAt, reason, thisUpdate, nextUpdate, producedAt, single: [ext], response: [ext] } */
async function ocsp(certDer, issuerDer, issuerKeys, o) {
  const st = o.state === 'revoked' ? F.tlv(0xa1, gen(o.revokedAt), ...(o.reason ? [F.tlv(0xa0, F.tlv(0x0a, Uint8Array.of(REASON_CODE[o.reason])))] : [])) : F.tlv(0x80);
  const single = F.seq(await certId(certDer, issuerDer), st, gen(o.thisUpdate), F.tlv(0xa0, gen(o.nextUpdate)), ...(o.single && o.single.length ? [F.tlv(0xa1, F.seq(...o.single))] : []));
  const tbs = F.seq(F.tlv(0xa1, parseCert(issuerDer.slice()).subject), gen(o.producedAt), F.seq(single), ...(o.response && o.response.length ? [F.tlv(0xa1, F.seq(...o.response))] : []));
  const basic = F.seq(tbs, ECDSA(), F.tlv(0x03, Uint8Array.of(0), await F.sign(issuerKeys.privateKey, tbs)));
  return F.seq(F.tlv(0x0a, Uint8Array.of(0)), F.tlv(0xa0, F.seq(F.oid('1.3.6.1.5.5.7.48.1.1'), F.tlv(0x04, basic))));
}
const fresh = { thisUpdate: NOW - HOUR, nextUpdate: NOW + 7 * DAY, producedAt: NOW - HOUR };

/* a signer that expired on EXPIRY, after the stamp, asked about on NOW; by: 'crl' or 'ocsp' (where its issuer answers) */
async function expiredAuthority(by) {
  const a = await F.authority({
    signer: { subject: NAME, notAfter: new Date(EXPIRY), exts: [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING]), by === 'crl' ? crldp('http://crl.inter.example/inter.crl') : aia('http://ocsp.signer.example/')] },
    inter: { exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN | F.KU_CRL_SIGN), aia('http://ocsp.inter.example/')] },
  });
  const fp = await S.fingerprint(RECORD);
  const reply = await F.token({ hash: S.fromHex(fp.sha512), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time: new Date(STAMP) });
  const file = await R.sealFile(RECORD, { reply, nonce: null, roots: [a.root.der] });
  const inter = async () => ({ index: 1, der: await ocsp(a.inter.der, a.root.der, a.rootKeys, fresh) });
  const line = async der => lineOf(await D.checkLines(file, { roots: [a.root.der], online: { nowMs: NOW, answers: [{ index: 0, der }, await inter()] } }, tr), 12);
  const check = der => V.checkRevocation([a.signer.der, a.inter.der], [{ kind: by, der }], NOW);
  const serial = parseCert(a.signer.der.slice()).serial;
  return { a, file, line, check, serial };
}
const PASSED = 'Checked online on 2026-11-25: none of the timestamp\'s certificates is revoked.';
const EXPIRED = `${NAME} has expired, so its issuer may no longer report on it: not checked.`;

test('CRL with ExpiredCertsOnCRL at or before notAfter: an expired certificate not listed reads good', async () => {
  const E = await expiredAuthority('crl');
  for (const at of [EXPIRY - 365 * DAY, EXPIRY]) {   /* before, and exactly at, notAfter */
    const der = await crl(E.a, { ...fresh, exts: [dateExt(ECOC, at)] });
    assert.equal(V.parseCrl(der).expiredCertsOnCRL, at);
    const r = await E.check(der);
    assert.equal(r.status, 'not-revoked'); assert.equal(r.certificates[0].retained, true);
    const l = await E.line(der);
    assert.equal(l.status, 'passed', l.text); assert.equal(l.text, PASSED);
  }
  /* a critical flag (DER TRUE) is fine: the extension is understood */
  const crit = await crl(E.a, { ...fresh, exts: [dateExt(ECOC, EXPIRY - DAY, { critical: true })] });
  assert.equal((await E.line(crit)).status, 'passed');
});

test('CRL with ExpiredCertsOnCRL at or before notAfter: an expired certificate listed reads revoked', async () => {
  const E = await expiredAuthority('crl');
  const der = await crl(E.a, { ...fresh, revoked: [{ serial: E.serial, at: STAMP + DAY, reason: 'keyCompromise' }], exts: [dateExt(ECOC, EXPIRY - DAY)] });
  await assert.rejects(E.check(der), e => e.code === 'certificate-revoked' && e.details.retained === true && e.details.reason === 'keyCompromise');
  const l = await E.line(der);
  assert.equal(l.status, 'failed'); assert.equal(l.text, `Checked online on 2026-11-25: ${NAME} was revoked on 2026-11-19 (its key was compromised), so this timestamp cannot be relied on.`);
  /* withdrawn after the stamp for a benign reason: the expired certificate's answer is authoritative, so passed */
  const sup = await crl(E.a, { ...fresh, revoked: [{ serial: E.serial, at: STAMP + DAY, reason: 'superseded' }], exts: [dateExt(ECOC, EXPIRY - DAY)] });
  const ls = await E.line(sup);
  assert.equal(ls.status, 'passed', ls.text); assert.match(ls.text, /withdrawn on 2026-11-19/);
  /* the same without the extension: not checked */
  const supNo = await crl(E.a, { ...fresh, revoked: [{ serial: E.serial, at: STAMP + DAY, reason: 'superseded' }] });
  assert.equal((await E.line(supNo)).text, EXPIRED);
});

test('cutoff after notAfter, or no extension: an expired certificate stays not checked', async () => {
  const E = await expiredAuthority('crl');
  for (const exts of [[], [dateExt(ECOC, EXPIRY + 1000)], [dateExt(ECOC, NOW - 2 * HOUR)]]) {
    const der = await crl(E.a, { ...fresh, exts });
    await assert.rejects(E.check(der), refused('revocation-stale'));
    const l = await E.line(der);
    assert.equal(l.status, 'notChecked'); assert.equal(l.text, EXPIRED);
  }
  const O = await expiredAuthority('ocsp');
  for (const single of [[], [dateExt(CUTOFF, EXPIRY + 1000)]]) {
    const der = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, single });
    assert.equal((await O.line(der)).text, EXPIRED);
  }
  /* archiveCutoff in the response extensions instead of the single answer (RFC 6960 4.4.4 says singleExtensions): not used */
  const misplaced = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, response: [dateExt(CUTOFF, EXPIRY - DAY)] });
  assert.equal((await O.line(misplaced)).text, EXPIRED);
});

test('OCSP with archiveCutoff at or before notAfter: an expired certificate is decided (good, withdrawn, revoked)', async () => {
  const O = await expiredAuthority('ocsp');
  const mk = s => ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, single: [dateExt(CUTOFF, EXPIRY - 30 * DAY)], ...s });
  const good = await mk({});
  assert.equal(V.parseOcsp(good).responses[0].archiveCutoff, EXPIRY - 30 * DAY);
  const r = await O.check(good);
  assert.equal(r.status, 'not-revoked'); assert.equal(r.certificates[0].retained, true);
  assert.equal((await O.line(good)).text, PASSED);
  const sup = await O.line(await mk({ state: 'revoked', revokedAt: STAMP + DAY, reason: 'superseded' }));
  assert.equal(sup.status, 'passed'); assert.match(sup.text, /withdrawn on 2026-11-19/);
  const kc = await O.line(await mk({ state: 'revoked', revokedAt: STAMP + DAY, reason: 'keyCompromise' }));
  assert.equal(kc.status, 'failed'); assert.match(kc.text, /its key was compromised/);
  /* still asked to be current: a stale answer with a cutoff is not a pass */
  const stale = await O.line(await mk({ producedAt: NOW - 2 * DAY, thisUpdate: NOW - 2 * DAY }));
  assert.equal(stale.status, 'notChecked');
  /* a certificate still in date: a cutoff before its notAfter changes nothing but marks it retained */
  const live = await V.checkRevocation([O.a.inter.der, O.a.root.der], [{ kind: 'ocsp', der: await ocsp(O.a.inter.der, O.a.root.der, O.a.rootKeys, { ...fresh, single: [dateExt(CUTOFF, NOW - 2 * HOUR)] }) }], NOW);
  assert.equal(live.status, 'not-revoked'); assert.equal(live.certificates[0].retained, true);
});

test('a malformed ExpiredCertsOnCRL or archiveCutoff fails closed: the item is unreadable, never good', async () => {
  const E = await expiredAuthority('crl'), O = await expiredAuthority('ocsp');
  const at = EXPIRY - DAY;
  const bad = [
    ['UTCTime, not GeneralizedTime', { value: F.tlv(0x17, enc.encode(timeText(at).slice(2) + 'Z')) }],
    ['fractional seconds', { value: F.tlv(0x18, enc.encode(timeText(at) + '.5Z')) }],
    ['no Z', { value: F.tlv(0x18, enc.encode(timeText(at))) }],
    ['a date that does not exist', { value: F.tlv(0x18, enc.encode('20260231000000Z')) }],
    ['bytes after the date', { value: new Uint8Array([...gen(at), 0x05, 0x00]) }],
    ['empty', { value: new Uint8Array(0) }],
    ['a SEQUENCE around the date', { value: F.seq(gen(at)) }],
    ['critical flag written out as FALSE (not DER)', { critical: false }],
  ];
  for (const [what, o] of bad) {
    const c = await crl(E.a, { ...fresh, exts: [dateExt(ECOC, at, o)] });
    assert.throws(() => V.parseCrl(c), refused('revocation-bad-data'), 'CRL: ' + what);
    await assert.rejects(E.check(c), refused('revocation-bad-data'), 'CRL: ' + what);
    assert.equal((await E.line(c)).status, 'notChecked', 'CRL: ' + what);
    const r = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, single: [dateExt(CUTOFF, at, o)] });
    assert.throws(() => V.parseOcsp(r), refused('revocation-bad-data'), 'OCSP: ' + what);
    assert.equal((await O.line(r)).status, 'notChecked', 'OCSP: ' + what);
  }
  /* a date later than the data that carry it, and the extension twice */
  const late = await crl(E.a, { ...fresh, exts: [dateExt(ECOC, fresh.thisUpdate + 1000)] });
  assert.throws(() => V.parseCrl(late), refused('revocation-bad-data'));
  const twice = await crl(E.a, { ...fresh, exts: [dateExt(ECOC, at), dateExt(ECOC, at)] });
  assert.throws(() => V.parseCrl(twice), refused('revocation-bad-data'));
  const lateCut = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, single: [dateExt(CUTOFF, fresh.producedAt + 1000)] });
  assert.throws(() => V.parseOcsp(lateCut), refused('revocation-bad-data'));
  /* a malformed extension beside a revoked entry: unreadable, so never good (not checked) */
  const hidden = await crl(E.a, { ...fresh, revoked: [{ serial: E.serial, at: STAMP + DAY, reason: 'superseded' }], exts: [dateExt(ECOC, at, { critical: false })] });
  assert.equal((await E.line(hidden)).status, 'notChecked');
});

test('review advice: cutoff exactly at notAfter (OCSP), mixed items, a retired issuer', async () => {
  const O = await expiredAuthority('ocsp');
  const eq = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, { ...fresh, single: [dateExt(CUTOFF, EXPIRY)] });
  assert.equal((await O.line(eq)).text, PASSED);
  /* two items for the same certificate, one retaining and one not: the one without is stale, so never a pass */
  const no = await ocsp(O.a.signer.der, O.a.inter.der, O.a.interKeys, fresh);
  await assert.rejects(V.checkRevocation([O.a.signer.der, O.a.inter.der], [{ kind: 'ocsp', der: eq }, { kind: 'ocsp', der: no }], NOW), refused('revocation-stale'));
  /* an issuer that has itself expired cannot speak for an expired certificate after its own notAfter */
  const a = await F.authority({ inter: { notAfter: new Date(NOW - DAY) }, signer: { notAfter: new Date(EXPIRY) } });
  const late = await ocsp(a.signer.der, a.inter.der, a.interKeys, { ...fresh, single: [dateExt(CUTOFF, EXPIRY - DAY)] });
  await assert.rejects(V.checkRevocation([a.signer.der, a.inter.der], [{ kind: 'ocsp', der: late }], NOW), refused('revocation-stale'));
});
