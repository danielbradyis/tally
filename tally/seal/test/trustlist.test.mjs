/* Tests for the EU trusted list checker (trustlist.mjs) and the qualified-stamp check (qualified.mjs).
   Run from tally/seal:  node --test     No network call. Real lists in fixtures/trust-lists/ (README, "Fixtures");
   made-up lists here are signed at test time with throwaway keys (forge.mjs) and a made-up Official Journal anchor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from '../trustlist.mjs';
import * as Q from '../qualified.mjs';
import * as S from '../seal.mjs';
import * as F from './forge.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const fx = name => new Uint8Array(readFileSync(here('./fixtures/' + name)));
const TL = name => fx('trust-lists/' + name);
const ES_LIST = here('./fixtures/trust-lists/ES-2026-11-04.xml');
const ES_URL = 'https://tsl.digital.gob.es/TSL.xml', IS_URL = 'https://tsl.fjarskiptastofa.is/library/skrar/tsl/tsl.xml';
const refused = code => e => { if (e instanceof L.TrustListError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || '') + ' ' + e.message); };
const txt = b => new TextDecoder().decode(b);
const b64 = b => Buffer.from(b).toString('base64');
const plan = () => JSON.parse(readFileSync(here('./fixtures/sample-plan.json'), 'utf8'));
let xmllint = false; try { execFileSync('xmllint', ['--version'], { stdio: 'pipe' }); xmllint = true; } catch { /* skipped */ }

/* ---------- made-up lists, signed like the real ones (enveloped, exclusive c14n, ECDSA P-256 with SHA-256) ---------- */
const TSLNS = 'http://uri.etsi.org/02231/v2#', DSNS = 'http://www.w3.org/2000/09/xmldsig#';
async function signList(src, keys, opts = {}) {
  const digest = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(L.excC14n(L.parseXml(src))))));
  const si = '<ds:SignedInfo xmlns:ds="' + DSNS + '"><ds:CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"/>'
    + '<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"/><ds:Reference URI=""><ds:Transforms>'
    + '<ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/><ds:Transform Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"/>'
    + '</ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/><ds:DigestValue>' + digest + '</ds:DigestValue></ds:Reference></ds:SignedInfo>';
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(L.excC14n(L.parseXml(si).root))));
  return src.replace('</TrustServiceStatusList>', '<ds:Signature xmlns:ds="' + DSNS + '">' + si + '<ds:SignatureValue>' + b64(sig) + '</ds:SignatureValue>'
    + (opts.inside || '') + '</ds:Signature></TrustServiceStatusList>');
}
async function signer(cn) {
  const keys = await F.newKey();
  const c = await F.cert({ subject: cn, issuer: cn, keys, signer: keys.privateKey, exts: [F.bc(false), F.ku(F.KU_SIGN)] });
  return { keys, der: c.der, b64: b64(c.der) };
}
const pointerXml = (country, url, certs) => '<OtherTSLPointer><ServiceDigitalIdentities><ServiceDigitalIdentity>'
  + certs.map(c => '<DigitalId><X509Certificate>' + c + '</X509Certificate></DigitalId>').join('') + '</ServiceDigitalIdentity></ServiceDigitalIdentities>'
  + '<TSLLocation>' + url + '</TSLLocation><AdditionalInformation><OtherInformation><SchemeTerritory>' + country + '</SchemeTerritory></OtherInformation>'
  + '<OtherInformation><ns3:MimeType xmlns:ns3="http://uri.etsi.org/02231/v2/additionaltypes#">application/vnd.etsi.tsl+xml</ns3:MimeType></OtherInformation></AdditionalInformation></OtherTSLPointer>';
const euXml = (uris, pointers) => '<?xml version="1.0" encoding="UTF-8"?>\n<TrustServiceStatusList xmlns="' + TSLNS + '"><SchemeInformation><TSLSequenceNumber>1</TSLSequenceNumber>'
  + '<SchemeTerritory>EU</SchemeTerritory><ListIssueDateTime>2026-11-01T00:00:00Z</ListIssueDateTime><SchemeInformationURI>' + uris.map(u => '<URI xml:lang="en">' + u + '</URI>').join('')
  + '</SchemeInformationURI><PointersToOtherTSL>' + pointers.join('') + '</PointersToOtherTSL></SchemeInformation></TrustServiceStatusList>';
const inst = (tag, i) => '<' + tag + '><ServiceTypeIdentifier>' + (i.type || L.QTST) + '</ServiceTypeIdentifier><ServiceName><Name xml:lang="en">' + i.name + '</Name></ServiceName>'
  + '<ServiceDigitalIdentity>' + (i.certs || []).map(c => '<DigitalId><X509Certificate>' + c + '</X509Certificate></DigitalId>').join('') + '</ServiceDigitalIdentity>'
  + '<ServiceStatus>' + i.status + '</ServiceStatus><StatusStartingTime>' + i.start + '</StatusStartingTime>';
const serviceXml = (now, history = []) => '<TSPService>' + inst('ServiceInformation', now) + '</ServiceInformation>'
  + (history.length ? '<ServiceHistory>' + history.map(h => inst('ServiceHistoryInstance', h) + '</ServiceHistoryInstance>').join('') + '</ServiceHistory>' : '') + '</TSPService>';
const tspXml = services => '<TrustServiceProvider><TSPInformation><TSPName><Name xml:lang="en">Made-up provider</Name></TSPName></TSPInformation><TSPServices>' + services.join('') + '</TSPServices></TrustServiceProvider>';
const nationalXml = (country, tsps) => '<?xml version="1.0" encoding="UTF-8"?>\n<TrustServiceStatusList xmlns="' + TSLNS + '"><SchemeInformation><TSLSequenceNumber>5</TSLSequenceNumber>'
  + '<SchemeTerritory>' + country + '</SchemeTerritory><ListIssueDateTime>2026-11-10T00:00:00Z</ListIssueDateTime></SchemeInformation>'
  + '<TrustServiceProviderList>' + tsps.join('') + '</TrustServiceProviderList></TrustServiceStatusList>';
const OJ = 'https://eur-lex.europa.eu/eli/C/2030/7/oj', OJ2 = 'https://eur-lex.europa.eu/eli/C/2031/8/oj';
const P = n => 'https://ec.europa.eu/tools/lotl/eu-lotl-pivot-' + n + '.xml';
const WITHDRAWN = 'http://uri.etsi.org/TrstSvc/TrustedList/Svcstatus/withdrawn';
const enc = s => new TextEncoder().encode(s);

/* one made-up world: an Official Journal key, an EU list signer, a national list signer for ZZ, a timestamp authority */
let W;
async function world() {
  if (W) return W;
  const oj = await signer('Made-up OJ key'), zz = await signer('Made-up ZZ list key'), rogue = await signer('Made-up rogue key');
  const tsa = await F.authority();
  const hash = await S.digest('SHA-512', S.canonicalBytes(plan()));
  const time = new Date(Date.UTC(2026, 10, 18, 12, 0, 0));
  const reply = await F.token({ hash, signerCert: tsa.signer, signerKeys: tsa.signerKeys, certs: [tsa.signer.der, tsa.inter.der], time });
  const anchor = { url: OJ, name: 'C/2030/7', certs: [oj.b64] };
  const eu = await signList(euXml([OJ], [pointerXml('ZZ', 'https://zz.example/tsl.xml', [zz.b64]), pointerXml('EU', L.LOTL_URL, [oj.b64])]), oj.keys);
  return (W = { oj, zz, rogue, tsa, hash, time, reply, anchor, eu });
}
const national = async (services, w, keys) => signList(nationalXml('ZZ', [tspXml(services)]), (keys || w.zz).keys);
async function verdict(svcXml, opts = {}) {
  const w = await world();
  const zz = opts.list || await national(svcXml, w);
  const r = await L.readTrustLists({ eu: enc(w.eu), national: { 'https://zz.example/tsl.xml': enc(zz) }, anchor: w.anchor });
  return { lists: r.lists, services: r.services, q: await Q.qualifiedStamp(r.services, w.reply, { hash: w.hash, nonce: null }) };
}

/* ---------- the anchor ---------- */
test('OJ certificates: SHA-256 of each matches section 1 of notice C/2026/1944, and they are Gloss\'s copy unchanged', async () => {
  const got = await Promise.all(L.OJ_CERTS.map(async c => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', L.fromBase64(c))))));
  assert.deepEqual(got, L.OJ_SHA256);
  const gloss = readFileSync(here('../../../gloss/source/web/sign.js'), 'utf8');
  for (const c of L.OJ_CERTS) assert.ok(gloss.includes("'" + c + "'"), 'a pinned certificate differs from Gloss\'s');
  assert.equal(L.OJ_URL, 'https://eur-lex.europa.eu/eli/C/2026/1944/oj');
});

/* ---------- real EU lists ---------- */
test('real EU list of 15 October 2026 (Gloss\'s fixture) checks out against the Official Journal', async () => {
  const r = await L.checkEuList(TL('EU-lotl-2026-10-15.xml'));
  assert.equal(r.oj, 'C/2026/1944'); assert.equal(r.pivots, 0); assert.equal(r.newer, false); assert.equal(r.sequence, '397');
  assert.ok(r.pointers.some(p => p.country === 'IS' && p.url === IS_URL && p.certs.length));
});
test('real EU list of 9 November 2026 (fetched from ec.europa.eu on 18 November) checks out', async () => {
  const r = await L.checkEuList(TL('EU-lotl-2026-11-09.xml'));
  assert.equal(r.sequence, '398'); assert.equal(r.issued, '2026-11-09T13:00:00Z'); assert.equal(r.pivots, 0); assert.equal(r.newer, false);
  assert.ok(r.pointers.some(p => p.country === 'ES' && p.url === ES_URL && p.certs.length));
});
test('real EU list: one changed byte, another notice, no signature, a DOCTYPE: each refused', async () => {
  const t = txt(TL('EU-lotl-2026-10-15.xml'));
  await assert.rejects(L.checkEuList(enc(t.replace('<TSLSequenceNumber>397<', '<TSLSequenceNumber>398<'))), refused('changed'));
  await assert.rejects(L.checkEuList(enc(t.split('eli/C/2026/1944/oj').join('eli/C/2026/9999/oj'))), e => refused('oj-unknown')(e) && e.newer === true);
  await assert.rejects(L.checkEuList(enc(t.replace(/<ds:Signature[^]*<\/ds:Signature>/, ''))), refused('not-signed'));
  await assert.rejects(L.checkEuList(enc(t.replace('?>', '?><!DOCTYPE x [<!ENTITY a "b">]>'))), refused('bad-xml'));
  const b = TL('EU-lotl-2026-10-15.xml'); b[b.length >> 1] ^= 1;   /* one bit, somewhere in the middle */
  await assert.rejects(L.checkEuList(b), e => e instanceof L.TrustListError);
});

/* ---------- real national list ---------- */
test('real Spanish list checks out against the certificates the real EU list names for ES', async () => {
  const r = await L.readTrustLists({ eu: TL('EU-lotl-2026-11-09.xml'), national: { [ES_URL]: TL('ES-2026-11-04.xml') } });
  assert.deepEqual(r.lists.map(l => [l.country, l.ok]), [['ES', true]]);
  assert.ok(r.services.length && r.services.every(s => s.country === 'ES'));
});
test('real Spanish list: changed, given for another country\'s address, not named, signed by another: each refused', async () => {
  const es = txt(TL('ES-2026-11-04.xml'));
  const changed = enc(es.replace(/(<ServiceStatus>)[^<]*/, '$1' + L.GRANTED + ' '));
  const r = await L.readTrustLists({ eu: TL('EU-lotl-2026-11-09.xml'), national: { [ES_URL]: changed, [IS_URL]: TL('ES-2026-11-04.xml'), 'https://example.org/tsl.xml': TL('ES-2026-11-04.xml') } });
  const by = Object.fromEntries(r.lists.map(l => [l.url, l.code]));
  assert.equal(by[ES_URL], 'changed');
  assert.equal(by[IS_URL], 'wrong-signer');   /* the certificates the EU list names for Iceland did not sign Spain's list */
  assert.equal(by['https://example.org/tsl.xml'], 'not-named');
  assert.equal(r.services.length, 0);
});

/* ---------- made-up EU lists: signer not in the Official Journal set, key changes ---------- */
test('a list signed by a certificate not in the Official Journal set is refused', async () => {
  const w = await world();
  const forged = await signList(euXml([L.OJ_URL], [pointerXml('ZZ', 'https://zz.example/tsl.xml', [w.rogue.b64])]), w.rogue.keys);
  await assert.rejects(L.checkEuList(enc(forged)), refused('wrong-signer'));   /* the real anchor */
  const forged2 = await signList(euXml([OJ], []), w.rogue.keys);
  await assert.rejects(L.checkEuList(enc(forged2), { anchor: w.anchor }), refused('wrong-signer'));
});
test('key changes are followed oldest first; a broken, missing, moved or strange one is refused', async () => {
  const A = await signer('Made-up A'), B = await signer('Made-up B');
  const anchor = { url: OJ, name: 'C/2030/7', certs: [A.b64] };
  const list = (uris, signers, by, loc = L.LOTL_URL) => signList(euXml(uris, [pointerXml('EU', loc, signers.map(s => s.b64))]), by.keys);
  const p10 = await list([P(10), OJ], [B], A), p20 = await list([P(20), P(10), OJ], [B], B);
  const ok = await L.checkEuList(enc(await list([P(20), P(10), OJ], [B], B)), { anchor, pivots: { [P(10)]: enc(p10), [P(20)]: enc(p20) } });
  assert.equal(ok.pivots, 2); assert.equal(ok.newer, false);
  assert.equal((await L.checkEuList(enc(await list([OJ], [A], A)), { anchor })).pivots, 0);
  await assert.rejects(L.checkEuList(enc(await list([OJ], [B], B)), { anchor }), refused('wrong-signer'));   /* skipped the key change */
  await assert.rejects(L.checkEuList(enc(await list([P(10), OJ], [B], B)), { anchor, pivots: { [P(10)]: enc(await list([P(10), OJ], [B], B)) } }), refused('pivot-failed'));
  await assert.rejects(L.checkEuList(enc(await list([P(10), OJ], [B], B)), { anchor }), refused('pivot-missing'));
  await assert.rejects(L.checkEuList(enc(await list([P(10), OJ], [B], B)), { anchor, pivots: { [P(10)]: enc(await list([P(10), OJ], [B], A, 'https://example.eu/lotl.xml')) } }), refused('moved'));
  await assert.rejects(L.checkEuList(enc(await list(['https://example.eu/pivot-1.xml', OJ], [A], A)), { anchor }), refused('pivot-address'));
  const newer = await L.checkEuList(enc(await list([OJ2, P(10), OJ], [B], B)), { anchor, pivots: { [P(10)]: enc(p10) } });
  assert.equal(newer.newer, true); assert.equal(newer.pivots, 1);
});

/* ---------- reading only the signed part ---------- */
test('services or pointers hidden inside the signature element (not covered by it) are never read', async () => {
  const w = await world();
  const fake = tspXml([serviceXml({ name: 'Hidden', status: L.GRANTED, start: '2020-01-01T00:00:00Z', certs: [b64(w.tsa.inter.der)] })]);
  const zz = await signList(nationalXml('ZZ', []), w.zz.keys, { inside: '<ds:Object><TrustServiceProviderList xmlns="' + TSLNS + '">' + fake + '</TrustServiceProviderList></ds:Object>' });
  const v = await verdict(null, { list: zz });
  assert.deepEqual(v.lists.map(l => l.ok), [true]);   /* the signature itself is fine */
  assert.equal(v.services.length, 0); assert.equal(v.q.qualified, false); assert.equal(v.q.code, 'not-on-list');
  const eu = await signList(euXml([OJ], []), w.oj.keys, { inside: '<ds:Object><PointersToOtherTSL xmlns="' + TSLNS + '">' + pointerXml('ZZ', 'https://zz.example/tsl.xml', [w.rogue.b64]) + '</PointersToOtherTSL></ds:Object>' });
  assert.equal((await L.checkEuList(enc(eu), { anchor: w.anchor })).pointers.length, 0);
});
test('a reference to an identifier used twice is refused', async () => {
  const w = await world();
  const signed = await signList(nationalXml('ZZ', []), w.zz.keys);
  const twice = signed.replace('<SchemeInformation>', '<SchemeInformation Id="x">').replace('<TrustServiceProviderList>', '<TrustServiceProviderList Id="x">')
    .replace('<ds:Reference URI="">', '<ds:Reference URI="#x"><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/><ds:DigestValue>AAAA</ds:DigestValue></ds:Reference><ds:Reference URI="">');
  await assert.rejects(L.checkNationalList(enc(twice), { country: 'ZZ', url: 'u', certs: [L.readCertificate(w.zz.der)] }), e => e instanceof L.TrustListError && ['signature-incomplete', 'changed'].includes(e.code));
});

/* ---------- the seal connection (made-up authority) ---------- */
const T0 = '2020-01-01T00:00:00Z', BEFORE = '2026-11-01T00:00:00Z', AFTER = '2026-11-30T00:00:00Z';
test('qualified: chain ends in a QTST service granted at the token\'s time (service names the CA)', async () => {
  const w = await world();
  const v = await verdict([serviceXml({ name: 'Made-up QTST', status: L.GRANTED, start: T0, certs: [b64(w.tsa.inter.der)] })]);
  assert.equal(v.q.qualified, true); assert.equal(v.q.service.country, 'ZZ'); assert.equal(v.q.service.name, 'Made-up QTST');
  assert.deepEqual(Q.qualifiedStatement(v.q), { code: 'qualified-eu-trusted-list', values: { service: 'Made-up QTST', provider: 'Made-up provider', country: 'ZZ', time: w.time.toISOString(), listIssued: '2026-11-10T00:00:00Z' } });
});
test('qualified: granted then, withdrawn only after the token\'s date', async () => {
  const w = await world();
  const v = await verdict([serviceXml({ name: 'Later withdrawn', status: WITHDRAWN, start: AFTER, certs: [b64(w.tsa.inter.der)] }, [{ name: 'Later withdrawn', status: L.GRANTED, start: T0 }])]);
  assert.equal(v.q.qualified, true); assert.equal(v.q.service.since, T0);
});
test('refused: a service withdrawn before the token\'s date', async () => {
  const w = await world();
  const v = await verdict([serviceXml({ name: 'Withdrawn', status: WITHDRAWN, start: BEFORE, certs: [b64(w.tsa.inter.der)] }, [{ name: 'Withdrawn', status: L.GRANTED, start: T0 }])]);
  assert.equal(v.q.qualified, false); assert.equal(v.q.code, 'not-granted-at-time'); assert.equal(Q.qualifiedStatement(v.q), null);
});
test('refused: a service first listed after the token\'s date; a QC service (not QTST); another authority', async () => {
  const w = await world();
  const late = await verdict([serviceXml({ name: 'Late', status: L.GRANTED, start: AFTER, certs: [b64(w.tsa.inter.der)] })]);
  assert.equal(late.q.code, 'not-yet-listed');
  const qc = await verdict([serviceXml({ type: 'http://uri.etsi.org/TrstSvc/Svctype/CA/QC', name: 'QC', status: L.GRANTED, start: T0, certs: [b64(w.tsa.inter.der)] })]);
  assert.equal(qc.services.length, 0); assert.equal(qc.q.code, 'not-on-list');
  const other = await F.authority();
  const o = await verdict([serviceXml({ name: 'Other', status: L.GRANTED, start: T0, certs: [b64(other.inter.der)] })]);
  assert.equal(o.q.qualified, false); assert.equal(o.q.code, 'not-on-list');
});
test('refused: the same service on a list not signed by the certificates the EU list names', async () => {
  const w = await world();
  const svc = [serviceXml({ name: 'Made-up QTST', status: L.GRANTED, start: T0, certs: [b64(w.tsa.inter.der)] })];
  const v = await verdict(null, { list: await national(svc, w, w.rogue) });
  assert.deepEqual(v.lists.map(l => l.code), ['wrong-signer']); assert.equal(v.q.qualified, false);
});
test('two anchors on one chain: the withdrawn signer entry does not hide the granted CA entry', async () => {
  const w = await world();
  const v = await verdict([serviceXml({ name: 'Unit (withdrawn)', status: WITHDRAWN, start: BEFORE, certs: [b64(w.tsa.signer.der)] }, [{ name: 'Unit', status: L.GRANTED, start: T0 }]),
    serviceXml({ name: 'CA (granted)', status: L.GRANTED, start: T0, certs: [b64(w.tsa.inter.der)] })]);
  assert.equal(v.q.qualified, true); assert.equal(v.q.service.name, 'CA (granted)');
});
test('a token for another record still throws (the seal\'s own checks come first)', async () => {
  const w = await world();
  const v = await verdict([serviceXml({ name: 'Made-up QTST', status: L.GRANTED, start: T0, certs: [b64(w.tsa.inter.der)] })]);
  await assert.rejects(Q.qualifiedStamp(v.services, w.reply, { hash: new Uint8Array(64), nonce: null }), e => e instanceof S.SealError && e.code === 'imprint-mismatch');
});

/* ---------- the real Sectigo token ---------- */
const sectigo = async services => Q.qualifiedStamp(services, fx('sectigo.tsr'), { hash: await S.digest('SHA-512', S.canonicalBytes(plan())), nonce: S.fromHex('619e4f24e9559e53') });
test('real Sectigo token without Spain\'s list: not qualified, because its service is on no list given', async () => {
  const r = await L.readTrustLists({ eu: TL('EU-lotl-2026-11-09.xml'), national: {} });
  const q = await sectigo(r.services);
  assert.equal(q.qualified, false); assert.equal(q.code, 'not-on-list');
});
test('real Sectigo token is a qualified stamp with Spain\'s list (committed fixture)', async () => {
  const r = await L.readTrustLists({ eu: TL('EU-lotl-2026-11-09.xml'), national: { [ES_URL]: new Uint8Array(readFileSync(ES_LIST)) } });
  assert.deepEqual(r.lists.map(l => [l.country, l.ok]), [['ES', true]]);
  const q = await sectigo(r.services);
  assert.equal(q.qualified, true); assert.equal(q.service.country, 'ES'); assert.equal(q.service.tsp, 'Sectigo (Europe) SL');
  assert.match(q.service.name, /Sectigo Qualified Time Stamping CA R35/); assert.equal(q.time, '2026-11-18T17:16:41.000Z');
  const d = await Q.qualifiedStamp(r.services, fx('digicert.tsr'), { hash: await S.digest('SHA-512', S.canonicalBytes(plan())), nonce: S.fromHex('3798a8ed528389c8') });
  assert.equal(d.qualified, false); assert.equal(d.code, 'not-on-list');
});

/* ---------- XML reader and canonical form, against xmllint ---------- */
const TRICKY = '<?xml version="1.0" encoding="UTF-8"?>\r\n<?pi before?>\n<!-- c -->\n<r xmlns="urn:d" xmlns:a="urn:a" xmlns:unused="urn:u" b="2" a:z="&lt;&#9;&quot;" a="1&#xA;x\ty">'
  + '<a:e xmlns="" x="&amp;">t&gt;&#x41;<![CDATA[<raw>&]]>\r\n<f/><g xmlns="urn:d"/></a:e><!-- gone --><h xml:lang="en" a:k="v">&#169;</h></r>\n<?pi after?>';
test('XML reader: refuses what it must (DOCTYPE, bad entity, unclosed, undeclared prefix, repeated attribute, two roots)', () => {
  for (const bad of ['<!DOCTYPE r><r/>', '<r>&nbsp;</r>', '<r><a></r>', '<p:r/>', '<r a="1" a="2"/>', '<r/><r/>', '<r xmlns:a="x" xmlns:b="x" a:k="1" b:k="2"/>', '<r>&#0;</r>', '<r>a & b</r>'])
    assert.throws(() => L.parseXml(bad), refused('bad-xml'), bad);
});
test('canonical form matches xmllint --exc-c14n (tricky sample, real EU list, real Spanish list)', { skip: !xmllint && 'xmllint not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-'));
  try {
    /* xmllint keeps comments (the with-comments form), so it reads the sample with its comments taken out; this
       module reads it with them, and must drop them. lxml (exclusive=True, with_comments=False) gave the same text. */
    for (const [k, b] of [['tricky', enc(TRICKY)], ['eu', TL('EU-lotl-2026-11-09.xml')], ['es', TL('ES-2026-11-04.xml')]]) {
      const f = join(dir, k + '.xml'); writeFileSync(f, k === 'tricky' ? TRICKY.replace(/<!--[^]*?-->/g, '') : b);
      const ref = execFileSync('xmllint', ['--exc-c14n', f], { maxBuffer: 64 << 20 }).toString('utf8');
      assert.equal(L.excC14n(L.parseXml(b)), ref, k);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- fixes after the security review of task 6 (checks/2026-11-18 security review task 6.md) ---------- */
test('review 1: many namespace declarations times many elements no longer exhaust memory; too many are refused', () => {
  const decl = n => Array.from({ length: n }, (_, k) => ' xmlns:p' + k + '="urn:' + k + '"').join('');
  const big = '<r' + decl(64) + '>' + '<a/>'.repeat(100000) + '</r>';
  const before = process.memoryUsage().heapUsed, t0 = Date.now();
  const d = L.parseXml(big);
  assert.equal(d.root.children.length, 100000);
  assert.ok(Date.now() - t0 < 5000, 'took ' + (Date.now() - t0) + ' ms');
  assert.ok(process.memoryUsage().heapUsed - before < 200 * 1024 * 1024, 'heap grew too much');
  assert.equal(d.root.children[0].scope, d.root.scope);   /* shared, not copied */
  assert.throws(() => L.parseXml('<r' + decl(65) + '/>'), refused('bad-xml'));
  assert.throws(() => L.parseXml('<r>' + ('<a' + decl(60) + '/>').repeat(70) + '</r>'), refused('bad-xml'));
});
test('review 2: a certificate that was the service\'s identity only in an older entry does not make a later token qualified', async () => {
  const w = await world(), other = await F.authority();
  const v = await verdict([serviceXml({ name: 'Re-keyed', status: L.GRANTED, start: '2022-01-01T00:00:00Z', certs: [b64(other.inter.der)] },
    [{ name: 'Re-keyed', status: WITHDRAWN, start: '2020-01-01T00:00:00Z', certs: [b64(w.tsa.inter.der)] }, { name: 'Re-keyed', status: L.GRANTED, start: '2018-01-01T00:00:00Z', certs: [b64(w.tsa.inter.der)] }])]);
  assert.equal(v.q.qualified, false); assert.equal(v.q.code, 'not-granted-at-time');
  /* the same history, with the token's certificate still the current identity: qualified */
  const ok = await verdict([serviceXml({ name: 'Same key', status: L.GRANTED, start: '2022-01-01T00:00:00Z', certs: [b64(w.tsa.inter.der)] },
    [{ name: 'Same key', status: WITHDRAWN, start: '2020-01-01T00:00:00Z' }, { name: 'Same key', status: L.GRANTED, start: '2018-01-01T00:00:00Z' }])]);
  assert.equal(ok.q.qualified, true);
});
test('review 8: a renewed certificate with the same name and key, listed after an expired one, is still found', async () => {
  const w = await world();
  const expired = await F.cert({ subject: 'Test intermediate (made up)', issuer: 'Test root (made up)', serial: 9, keys: w.tsa.interKeys, signer: w.tsa.rootKeys.privateKey,
    exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN | F.KU_CRL_SIGN)], notBefore: new Date(Date.UTC(2015, 0, 1)), notAfter: new Date(Date.UTC(2019, 0, 1)) });
  const v = await verdict([serviceXml({ name: 'Renewed', status: L.GRANTED, start: T0, certs: [b64(expired.der), b64(w.tsa.inter.der)] })]);
  assert.equal(v.q.qualified, true, JSON.stringify({ code: v.q.code, chain: v.q.chainCode }));
});
