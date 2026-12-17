/* Tally seal, task 7: revocation. Checks OCSP responses (RFC 6960) and CRLs (RFC 5280) that were fetched when a
   seal was stamped and stored with it (timestamps report, section 4, item 3), against the certificate chain of the
   token, at the token's time. Plain JavaScript, no dependency, no network call: the caller fetches, this module
   only reads bytes. What is and is not checked: README.md, "Revocation". MIT licence, Copyright (c) 2026 Daniel Brady. */
import { SealError, internals } from './seal.mjs';

const { readNode, kids, val, raw, oidText, parseCert, sigAlgOf, verifyWith, same, generalizedTime, certTime, commonName, X, PROCESSED } = internals;
const fail = (code, message, details) => { const e = new SealError(code, message); if (details) e.details = details; throw e; };
const bad = message => fail('revocation-bad-data', 'Revocation data stored with the seal cannot be read: ' + message);

export const MAX_ITEMS = 32;                    /* OCSP responses and CRLs stored with one stamp */
export const MAX_ITEM_BYTES = 4 * 1024 * 1024;  /* one item; a sealed file is at most 8 MB of text */
export const MAX_AFTER_MS = 24 * 3600 * 1000;   /* data issued after the token's time must be issued within this */
const MAX_CHAIN = 8, MAX_RESPONDERS = 8;
export const KINDS = ['ocsp', 'crl'];
const O = {
  ocspBasic: '1.3.6.1.5.5.7.48.1.1', ocspSigning: '1.3.6.1.5.5.7.3.9', ocspNoCheck: '1.3.6.1.5.5.7.48.1.5',
  idp: '2.5.29.28', crldp: '2.5.29.31', deltaIndicator: '2.5.29.27', reasonCode: '2.5.29.21',
  expiredCertsOnCRL: '2.5.29.60', archiveCutoff: '1.3.6.1.5.5.7.48.1.6',
};
const CERTID_HASH = { '1.3.14.3.2.26': 'SHA-1', '2.16.840.1.101.3.4.2.1': 'SHA-256', '2.16.840.1.101.3.4.2.2': 'SHA-384', '2.16.840.1.101.3.4.2.3': 'SHA-512' };
export const REASONS = ['unspecified', 'keyCompromise', 'cACompromise', 'affiliationChanged', 'superseded', 'cessationOfOperation', 'certificateHold', 'unused', 'removeFromCRL', 'privilegeWithdrawn', 'aACompromise'];
const KU_SIGN = 0x80 | 0x40, KU_CRL_SIGN = 0x02;

/* Any parsing error inside fn becomes 'revocation-bad-data'; the module's own refusals pass through unchanged. */
function parsing(what, fn) {
  try { return fn(); }
  catch (e) { if (e instanceof SealError && !e.code.startsWith('revocation')) bad(what + ' (' + e.code + ')'); throw e; }
}
const top = (b, tag, what) => { const n = readNode(b, 0, b.length, 0); if (n.tag !== tag || n.end !== b.length) bad(what + ' is not built as expected'); return n; };
const need = (n, tag, what) => (n && n.tag === tag) ? n : bad(what + ' is not built as expected');
const enumOf = (b, n) => { const v = val(b, n); if (v.length !== 1 || v[0] & 0x80) bad('a number is out of range'); return v[0]; };
const timeOf = (b, n) => (n.tag === 0x17 || n.tag === 0x18) ? certTime(b, n) : bad('a date is missing');
/* Extensions (a SEQUENCE node): [{ id, critical, explicitFalse, value }]; the same extension twice is refused.
   explicitFalse: the critical flag is written out as FALSE, which DER does not allow (a default is left out). */
function extensions(b, seqNode) {
  const out = [];
  for (const e of kids(b, need(seqNode, 0x30, 'extensions'))) {
    const p = kids(b, need(e, 0x30, 'an extension'));
    const id = oidText(val(b, need(p[0], 0x06, 'an extension name')));
    let critical = false, explicitFalse = false, k = 1;
    if (p[1] && p[1].tag === 0x01) { const v = val(b, p[1]); if (v.length !== 1 || (v[0] !== 0 && v[0] !== 0xff)) bad('a critical flag is malformed'); critical = v[0] === 0xff; explicitFalse = !critical; k = 2; }
    if (p.length !== k + 1) bad('an extension is malformed');
    if (out.some(x => x.id === id)) bad('an extension appears twice');
    out.push({ id, critical, explicitFalse, value: val(b, need(p[k], 0x04, 'an extension value')).slice() });
  }
  return out;
}
/* ExpiredCertsOnCRL (X.509, id-ce-expiredCertsOnCRL 2.5.29.60) and archiveCutoff (RFC 6960 4.4.4) are each one
   GeneralizedTime. Read strictly: exactly one DER GeneralizedTime in whole seconds (YYYYMMDDHHMMSSZ), nothing after
   it, a critical flag only in DER form, a date no later than the date of the data that carry it. Either one being
   malformed makes the whole item unreadable (never "good"). */
function retentionDate(x, latest, what) {
  if (x.explicitFalse) bad(what + ' is malformed');
  const n = readNode(x.value, 0, x.value.length, 0);
  if (n.tag !== 0x18 || n.end !== x.value.length) bad(what + ' is malformed');
  const v = val(x.value, n);
  if (!/^\d{14}Z$/.test(String.fromCharCode(...v))) bad(what + ' is not a date in whole seconds');
  const at = generalizedTime(v);
  if (at > latest) bad(what + ' is later than the data that carry it');
  return at;
}
function signatureOf(b, algN, sigN) {
  const alg = sigAlgOf(b, need(algN, 0x30, 'the signature algorithm'), 'revocation-bad-data');
  if (!alg.hash) bad('the signature names no hash');
  const bits = val(b, need(sigN, 0x03, 'the signature'));
  if (bits[0] !== 0) bad('the signature is not whole bytes');
  return { alg, signature: bits.subarray(1).slice() };
}

/* ---------- OCSP (RFC 6960, section 4.2.1) ---------- */
export function parseOcsp(der) {
  return parsing('the OCSP response', () => {
    const t = top(der, 0x30, 'the OCSP response');
    const [statusN, bytesN, extra] = kids(der, t);
    if (extra) bad('the OCSP response has unexpected parts');
    const status = enumOf(der, need(statusN, 0x0a, 'the OCSP status'));
    if (status !== 0) bad('the responder did not answer (OCSP status ' + status + ')');
    const rb = kids(der, need(kids(der, need(bytesN, 0xa0, 'the OCSP body'))[0], 0x30, 'the OCSP body'));
    if (rb.length !== 2 || oidText(val(der, need(rb[0], 0x06, 'the OCSP type'))) !== O.ocspBasic) bad('the OCSP response is not of the basic type');
    const b = val(der, need(rb[1], 0x04, 'the OCSP body')).slice();
    const bt = top(b, 0x30, 'the basic OCSP response');
    const [tbsN, algN, sigN, certsN, more] = kids(b, bt);
    if (more || (certsN && certsN.tag !== 0xa0)) bad('the basic OCSP response has unexpected parts');
    const { alg, signature } = signatureOf(b, algN, sigN);
    const tbs = kids(b, need(tbsN, 0x30, 'the signed part'));
    let i = 0;
    if (tbs[0] && tbs[0].tag === 0xa0) { const v = val(b, need(kids(b, tbs[0])[0], 0x02, 'the version')); if (v.length !== 1 || v[0] !== 0) bad('unknown OCSP version'); i = 1; }
    if (!tbs[i] || (tbs[i].tag !== 0xa1 && tbs[i].tag !== 0xa2)) bad('the responder is not named');
    const producedAt = generalizedTime(val(b, need(tbs[i + 1], 0x18, 'the production time')));
    const respNodes = kids(b, need(tbs[i + 2], 0x30, 'the list of answers'));
    const tail = tbs.slice(i + 3);
    if (tail.length > 1 || (tail[0] && tail[0].tag !== 0xa1)) bad('the signed part has unexpected parts');
    if (tail[0] && extensions(b, kids(b, tail[0])[0]).some(e => e.critical)) bad('the response has a critical extension this version cannot check');
    if (!respNodes.length) bad('the response answers nothing');
    const responses = respNodes.map(n => {
      const s = kids(b, need(n, 0x30, 'an answer'));
      const cid = kids(b, need(s[0], 0x30, 'the certificate identifier'));
      if (cid.length !== 4) bad('the certificate identifier is malformed');
      const ha = kids(b, need(cid[0], 0x30, 'the identifier hash'));
      if (ha.length > 2 || (ha[1] && (ha[1].tag !== 0x05 || ha[1].end !== ha[1].body))) bad('the identifier hash is malformed');
      const hash = CERTID_HASH[oidText(val(b, need(ha[0], 0x06, 'the identifier hash')))];
      if (!hash) bad('the identifier uses a hash this version cannot read');
      const st = s[1]; let state, revokedAt = null, reason = null;
      if (!st) bad('an answer has no status');
      if (st.tag === 0x80 && st.end === st.body) state = 'good';
      else if (st.tag === 0x82 && st.end === st.body) state = 'unknown';
      else if (st.tag === 0xa1) {
        state = 'revoked';
        const r = kids(b, st);
        revokedAt = generalizedTime(val(b, need(r[0], 0x18, 'the revocation time')));
        if (r[1]) { reason = REASONS[enumOf(b, need(kids(b, need(r[1], 0xa0, 'the reason'))[0], 0x0a, 'the reason'))] || 'unknown-reason'; }
        if (r.length > 2) bad('the revocation details are malformed');
      } else bad('an answer has a status that is not good, revoked or unknown');
      const thisUpdate = generalizedTime(val(b, need(s[2], 0x18, 'the time of the answer')));
      let k = 3, nextUpdate = null, archiveCutoff = null;
      if (s[k] && s[k].tag === 0xa0) { nextUpdate = generalizedTime(val(b, need(kids(b, s[k])[0], 0x18, 'the next update'))); k++; }
      if (s[k] && s[k].tag === 0xa1) {
        for (const x of extensions(b, kids(b, s[k])[0])) {
          if (x.id === O.archiveCutoff) archiveCutoff = retentionDate(x, producedAt, 'the archive cutoff');
          else if (x.critical) bad('an answer has a critical extension this version cannot check');
        }
        k++;
      }
      if (s.length !== k) bad('an answer has unexpected parts');
      return {
        hash, nameHash: val(b, need(cid[1], 0x04, 'the name hash')).slice(), keyHash: val(b, need(cid[2], 0x04, 'the key hash')).slice(),
        serial: val(b, need(cid[3], 0x02, 'the serial number')).slice(), state, revokedAt, reason, thisUpdate, nextUpdate, archiveCutoff,
      };
    });
    let certs = [];
    if (certsN) {
      const list = kids(b, need(kids(b, certsN)[0], 0x30, 'the responder certificates'));
      if (list.length > MAX_RESPONDERS) bad('the response carries too many certificates');
      certs = list.map(n => parseCert(raw(b, need(n, 0x30, 'a responder certificate')).slice()));
    }
    return { kind: 'ocsp', tbs: raw(b, tbsN).slice(), alg, signature, producedAt, responses, certs };
  });
}

/* ---------- CRL (RFC 5280, section 5) ---------- */
export function parseCrl(der) {
  return parsing('the CRL', () => {
    const t = top(der, 0x30, 'the CRL');
    const [tbsN, algN, sigN, extra] = kids(der, t);
    if (extra) bad('the CRL has unexpected parts');
    const { alg, signature } = signatureOf(der, algN, sigN);
    const tbs = kids(der, need(tbsN, 0x30, 'the signed part'));
    let i = 0;
    if (tbs[0] && tbs[0].tag === 0x02) { const v = val(der, tbs[0]); if (v.length !== 1 || v[0] !== 1) bad('unknown CRL version'); i = 1; }
    if (!same(raw(der, need(tbs[i], 0x30, 'the inner algorithm')), raw(der, algN))) bad('the CRL names two different signature algorithms');
    const issuer = raw(der, need(tbs[i + 1], 0x30, 'the issuer')).slice();
    const thisUpdate = timeOf(der, tbs[i + 2] || bad('the CRL has no date'));
    let k = i + 3, nextUpdate = null, entries = [], exts = [];
    if (tbs[k] && (tbs[k].tag === 0x17 || tbs[k].tag === 0x18)) { nextUpdate = timeOf(der, tbs[k]); k++; }
    if (tbs[k] && tbs[k].tag === 0x30) {
      entries = kids(der, tbs[k]).map(n => {
        const e = kids(der, need(n, 0x30, 'an entry'));
        if (e.length < 2 || e.length > 3) bad('an entry is malformed');
        const serial = val(der, need(e[0], 0x02, 'an entry\'s serial number')).slice(), at = timeOf(der, e[1]);
        let reason = null;
        if (e[2]) for (const x of extensions(der, e[2])) {
          if (x.critical) bad('an entry has a critical extension this version cannot check');
          if (x.id === O.reasonCode) { const r = top(x.value, 0x0a, 'a reason'); reason = REASONS[enumOf(x.value, r)] || 'unknown-reason'; }
        }
        return { serial, at, reason };
      });
      k++;
    }
    if (tbs[k] && tbs[k].tag === 0xa0) { exts = extensions(der, kids(der, tbs[k])[0]); k++; }
    if (tbs.length !== k) bad('the CRL has unexpected parts');
    let idp = null, expiredCertsOnCRL = null;
    for (const x of exts) {
      if (x.id === O.deltaIndicator) bad('a delta CRL lists only changes, so it cannot show that a certificate was not revoked');
      if (x.id === O.idp) idp = readIdp(x.value);
      else if (x.id === O.expiredCertsOnCRL) expiredCertsOnCRL = retentionDate(x, thisUpdate, 'the ExpiredCertsOnCRL date');
      else if (x.critical) bad('the CRL has a critical extension this version cannot check');
    }
    return { kind: 'crl', tbs: raw(der, tbsN).slice(), alg, signature, issuer, thisUpdate, nextUpdate, entries, idp, expiredCertsOnCRL };
  });
}
/* issuingDistributionPoint: { [0] distributionPoint, [1] onlyContainsUserCerts, [2] onlyContainsCACerts,
   [3] onlySomeReasons, [4] indirectCRL, [5] onlyContainsAttributeCerts }. A CRL limited to some reasons, indirect, or
   for attribute certificates is refused: it cannot show that a certificate was not revoked for every reason. */
function readIdp(v) {
  const t = top(v, 0x30, 'the distribution point');
  const out = { point: null, onlyUser: false, onlyCA: false };
  for (const n of kids(v, t)) {
    if (n.tag === 0xa0) out.point = raw(v, n).slice();
    else if (n.tag === 0x81 || n.tag === 0x82 || n.tag === 0x84 || n.tag === 0x85) {
      const b = val(v, n); if (b.length !== 1 || b[0] !== 0xff) bad('the distribution point is malformed');   /* DER: a default FALSE is left out */
      if (n.tag === 0x81) out.onlyUser = true; else if (n.tag === 0x82) out.onlyCA = true; else bad('an indirect or attribute CRL is not supported');
    } else if (n.tag === 0x83) bad('a CRL limited to some reasons cannot show that a certificate was not revoked');
    else bad('the distribution point is malformed');
  }
  return out;
}
/* The names of a DistributionPointName ([0] node bytes): each GeneralName of a fullName, as DER bytes. A name relative
   to the CRL issuer is returned whole, so it matches only an identical field. */
function pointNames(bytes) {
  const n = top(bytes, 0xa0, 'a distribution point name');
  const inner = kids(bytes, n);
  if (inner.length !== 1) bad('a distribution point name is malformed');
  if (inner[0].tag !== 0xa0) return [bytes];
  const names = kids(bytes, inner[0]).map(g => raw(bytes, g).slice());
  if (!names.length) bad('a distribution point name is empty');
  return names;
}
/* Does this CRL's scope include certificate c? A CRL limited to distribution points covers c only if c names one of
   the same points (RFC 5280 6.3.3 b.2.i: one name in common, compared byte for byte) in an entry with no reasons and no
   other CRL issuer. */
function crlScopeCovers(idp, c) {
  if (!idp) return true;
  if ((idp.onlyUser && c.ca) || (idp.onlyCA && !c.ca)) return false;
  if (!idp.point) return true;
  const e = c.ext[O.crldp];
  if (!e) return false;
  return parsing('a certificate\'s CRL distribution points', () => {
    const t = top(e.value, 0x30, 'the CRL distribution points');
    const want = pointNames(idp.point);
    return kids(e.value, t).some(dp => {
      const p = kids(e.value, need(dp, 0x30, 'a distribution point'));
      if (p.length !== 1 || p[0].tag !== 0xa0) return false;
      return pointNames(raw(e.value, p[0]).slice()).some(a => want.some(b => same(a, b)));
    });
  });
}

/* ---------- checking ---------- */
const hashWith = async (alg, b) => new Uint8Array(await globalThis.crypto.subtle.digest(alg, b));
const keyBits = spki => parsing('a key', () => { const t = top(spki, 0x30, 'a key'); const bits = val(spki, need(kids(spki, t)[1], 0x03, 'a key')); return bits.subarray(1); });
const serialOf = c => val(c.serial, readNode(c.serial, 0, c.serial.length, 0));   /* the INTEGER's content bytes */
const verifies = async (spki, alg, signature, data, who) => {
  try { return (await verifyWith(spki, alg.key, alg.hash, signature, data, who)).ok; }
  catch (e) { if (e instanceof SealError) return false; throw e; }
};
const iso = ms => new Date(ms).toISOString();
/* Data about certificate c, issued at thisUpdate, valid to nextUpdate (or null), speaks for the token's time t if it
   was in force at t, or was issued after t but within MAX_AFTER_MS (so a revocation before t would show in it), and
   was issued while c was still in date (CRLs may drop expired certificates), unless the data say they keep reporting
   on certificates that expired on or after a date no later than c's notAfter (retains(): ExpiredCertsOnCRL or
   archiveCutoff); data issued after c expired must still be issued while c's issuer was in date (review B, advice 1). */
const retains = (cutoff, c) => cutoff !== null && cutoff <= c.notAfter;
function current(thisUpdate, nextUpdate, t, c, cutoff, issuer) {
  if (thisUpdate > c.notAfter && (!retains(cutoff, c) || thisUpdate > issuer.notAfter)) return false;
  if (thisUpdate < c.notBefore) return false;   /* review task 7, advice 2: made while c existed */
  if (thisUpdate <= t) return nextUpdate !== null && t <= nextUpdate;
  return thisUpdate - t <= MAX_AFTER_MS;
}
/* Is the OCSP response signed by the issuer itself, or by a responder certificate the issuer signed for OCSP signing
   (valid when the response was produced)? Returns true or false. The responder certificate's own revocation is not
   checked, so it must carry id-pkix-ocsp-nocheck (RFC 6960 4.2.2.2.1; README). */
async function ocspAuthorised(resp, issuer) {
  if (await verifies(issuer.spki, resp.alg, resp.signature, resp.tbs, 'the OCSP responder')) return true;
  for (const r of resp.certs) {
    if (!same(r.issuer, issuer.subject)) continue;
    if (!r.eku || !r.eku.includes(O.ocspSigning)) continue;
    if (r.ku !== null && !(r.ku & KU_SIGN)) continue;
    if (!r.ext[O.ocspNoCheck]) continue;   /* review task 7, advice 1: a responder whose own revocation cannot be checked here must say it needs none */
    if (resp.producedAt < r.notBefore || resp.producedAt > r.notAfter) continue;
    if (Object.keys(r.ext).some(id => r.ext[id].critical && !PROCESSED.includes(id))) continue;
    let alg;
    try { alg = sigAlgOf(r.der, r.alg, 'revocation-bad-data'); } catch (e) { if (e instanceof SealError) continue; throw e; }
    if (!alg.hash || !(await verifies(issuer.spki, alg, r.signature, r.tbs, 'the OCSP responder\'s certificate'))) continue;
    if (await verifies(r.spki, resp.alg, resp.signature, resp.tbs, 'the OCSP responder')) return true;
  }
  return false;
}

/* checkRevocation(chain, items, t): chain is the token's certificate chain as readResponse returns it (DER list, the
   signer first, the trusted root last); items are [{ kind: 'ocsp' | 'crl', der }]; t is the token's time (ms).
   Every certificate except the trusted root must be covered; the trusted root is trusted as given (its own revocation
   is a matter for whoever chose it, README). Every item must be readable, signed by the right key, about a
   certificate in this chain, and current at t; otherwise it is refused (throws SealError):
   'revocation-bad-data', 'revocation-wrong-signature', 'revocation-other-certificate', 'revocation-stale',
   'revocation-status-unknown', and 'certificate-revoked' (details: { index, name, time, reason, kind, retained }), which wins
   over the others. Returns { status: 'not-revoked' | 'not-covered' | 'only-trusted-root' (the signer is itself the root: nothing to
   cover), certificates: [{ index, name, status: 'good' |
   'not-covered' | 'trusted-root', by: ['ocsp' | 'crl'], retained }], notCovered: [names] }. retained (and the same in
   the details of 'certificate-revoked'): true only when every item that covered the certificate says, by
   ExpiredCertsOnCRL or archiveCutoff, that it still reports on it after its notAfter; the caller needs this to trust an
   answer about an expired certificate. Names come from the certificates:
   escape before showing. 'not-revoked' is returned only when every certificate below the root is covered. */
export async function checkRevocation(chain, items, t) {
  if (!Array.isArray(chain) || !chain.length || chain.length > MAX_CHAIN || !chain.every(c => c instanceof Uint8Array)) fail('revocation-bad-input', 'checkRevocation needs the chain (1 to ' + MAX_CHAIN + ' certificates).');
  if (!Array.isArray(items) || items.length > MAX_ITEMS) fail('revocation-bad-input', 'checkRevocation needs a list of at most ' + MAX_ITEMS + ' items.');
  if (!Number.isFinite(t)) fail('revocation-bad-input', 'checkRevocation needs the token\'s time.');
  const certs = chain.map(d => parseCert(d.slice()));
  for (let i = 0; i + 1 < certs.length; i++) if (!same(certs[i].issuer, certs[i + 1].subject)) fail('revocation-bad-input', 'The chain is not in order.');
  for (const it of items) if (!it || !KINDS.includes(it.kind) || !(it.der instanceof Uint8Array) || it.der.length > MAX_ITEM_BYTES) fail('revocation-bad-input', 'Each item is { kind: \'ocsp\' | \'crl\', der } (at most 4 MB).');
  const below = certs.length - 1;   /* certificates that have their issuer in the chain */
  const by = certs.map(() => []), kept = certs.map(() => []);
  let revoked = null, firstError = null;
  const note = e => { if (!(e instanceof SealError)) throw e; if (e.code === 'certificate-revoked') { if (!revoked) revoked = e; } else if (!firstError) firstError = e; };
  /* review task 7, advice 3: an unreadable item is noted, not thrown at once, so a revocation in another item still shows */
  const parsed = [];
  for (const it of items) { try { parsed.push(it.kind === 'ocsp' ? parseOcsp(it.der.slice()) : parseCrl(it.der.slice())); } catch (e) { note(e); } }
  const revokedErr = (i, at, reason, kind, retained) => { try { fail('certificate-revoked', 'A certificate in the chain is revoked.', { index: i, name: commonName(certs[i].subject), time: at === null ? null : iso(at), reason, kind, retained }); } catch (e) { note(e); } };

  for (const p of parsed) {
    try {
      let covers = 0;
      if (p.kind === 'ocsp') {
        for (let i = 0; i < below; i++) {
          const c = certs[i], issuer = certs[i + 1], serial = serialOf(c);
          for (const s of p.responses) {
            if (!same(s.serial, serial) || !same(s.nameHash, await hashWith(s.hash, c.issuer)) || !same(s.keyHash, await hashWith(s.hash, keyBits(issuer.spki)))) continue;
            covers++;
            if (!(await ocspAuthorised(p, issuer))) fail('revocation-wrong-signature', 'An OCSP response is not signed by the certificate\'s issuer or a responder it named.');
            if (s.state === 'revoked') { revokedErr(i, s.revokedAt, s.reason, 'ocsp', retains(s.archiveCutoff, c)); continue; }
            if (s.state === 'unknown') fail('revocation-status-unknown', 'An OCSP responder does not know a certificate in the chain.');
            if (!current(s.thisUpdate, s.nextUpdate, t, c, s.archiveCutoff, issuer)) fail('revocation-stale', 'An OCSP response is not current at the token\'s time.');
            by[i].push('ocsp'); kept[i].push(retains(s.archiveCutoff, c));
          }
        }
      } else {
        for (let i = 0; i < below; i++) {
          const c = certs[i], issuer = certs[i + 1];
          if (!same(p.issuer, c.issuer) || !crlScopeCovers(p.idp, c)) continue;
          covers++;
          if ((issuer.ku !== null && !(issuer.ku & KU_CRL_SIGN)) || !(await verifies(issuer.spki, p.alg, p.signature, p.tbs, 'the CRL issuer')))
            fail('revocation-wrong-signature', 'A CRL is not signed by the certificate\'s issuer.');
          const hit = p.entries.find(e => same(e.serial, serialOf(c)));
          if (hit) { revokedErr(i, hit.at, hit.reason, 'crl', retains(p.expiredCertsOnCRL, c)); continue; }
          if (!current(p.thisUpdate, p.nextUpdate, t, c, p.expiredCertsOnCRL, issuer)) fail('revocation-stale', 'A CRL is not current at the token\'s time.');
          by[i].push('crl'); kept[i].push(retains(p.expiredCertsOnCRL, c));
        }
      }
      if (!covers) fail('revocation-other-certificate', 'Revocation data stored with the seal are about a certificate that is not in this chain.');
    } catch (e) { note(e); }
  }
  if (revoked) throw revoked;
  if (firstError) throw firstError;
  const out = certs.map((c, i) => ({ index: i, name: commonName(c.subject), status: i === below ? 'trusted-root' : by[i].length ? 'good' : 'not-covered', by: [...new Set(by[i])], retained: kept[i].length > 0 && kept[i].every(Boolean) }));
  const notCovered = out.filter(c => c.status === 'not-covered').map(c => c.name);
  return { status: below === 0 ? 'only-trusted-root' : notCovered.length ? 'not-covered' : 'not-revoked', certificates: out, notCovered };
}
