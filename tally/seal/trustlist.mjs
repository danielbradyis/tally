/* EU trusted lists (eIDAS) for the seal: checks the EU List of Trusted Lists against the certificates the European
   Commission published in the Official Journal, follows its key changes (pivot lists), checks each national list
   against the certificates the EU list names for that country, and returns the qualified timestamp services
   (type QTST) with their certificates, status and status history.
   Same checks as Gloss's gloss/source/web/sign.js (section "EU List of Trusted Lists"), rewritten without the page:
   no DOM, no translation, no storage, no network call. The caller passes the bytes of every list it fetched; codes
   and values come out. Its own small XML reader (no DTD, no entities beyond the five predefined) and Exclusive XML
   Canonicalization 1.0, so it runs the same in Node 20 or later and in a browser (WebCrypto for the signatures).
   Pure on purpose, with no import from Tally code: when a second program uses it, it moves to shared/
   (docs/DECISIONS.md, 2026-11-18). What is and is not checked: README.md, "EU trusted list".
   MIT licence, Copyright (c) 2026 Daniel Brady. */

export class TrustListError extends Error {
  /* code is stable, for tests and for the page to translate; message is plain English for logs */
  constructor(code, message, extra) { super(message); this.name = 'TrustListError'; this.code = code; Object.assign(this, extra || {}); }
}
const fail = (code, message, extra) => { throw new TrustListError(code, message, extra); };

export const LOTL_URL = 'https://ec.europa.eu/tools/lotl/eu-lotl.xml';
export const QTST = 'http://uri.etsi.org/TrstSvc/Svctype/TSA/QTST';
export const GRANTED = 'http://uri.etsi.org/TrstSvc/TrustedList/Svcstatus/granted';
const TSL = 'http://uri.etsi.org/02231/v2#';
const DS = 'http://www.w3.org/2000/09/xmldsig#';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const EXC_C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';
export const MAX_LIST = 32 * 1024 * 1024;   /* bytes of one list (the largest national lists are a few MB) */
const MAX_DEPTH = 64, MAX_PIVOTS = 32, MAX_CERTS = 64, MAX_NS_ELEMENT = 64, MAX_NS_DOC = 4096;

/* ---------- Anchor: the Official Journal notice (as in Gloss; Daniel's decision of 2026-10-21) ----------
   Notice C/2026/1944 of 15 April 2026 (https://eur-lex.europa.eu/eli/C/2026/1944/oj): the certificates in its Annex,
   copied unchanged from gloss/source/web/sign.js (OJ_CERTS). Each one's SHA-256 matches the digest printed in section 1
   of the notice: Gloss's test "OJ: pinned certificates match the Official Journal" and test/trustlist.test.mjs both
   check it. When the Commission publishes a new notice, the EU list names it above this one and `newer` comes back
   true; then this anchor must be replaced by the new notice's certificates, as Gloss's comment explains. */
export const OJ_URL = 'https://eur-lex.europa.eu/eli/C/2026/1944/oj', OJ_NAME = 'C/2026/1944';
export const OJ_SHA256 = ['wGQcT31WxDGxySR0Lbf86cHu99f9ISETonaEhrOrzcU=', '4KYg+7Z0c2K7kzrEQWnWdqVTREcWz18xYF8SoiuDlrE=',
  '334pNgw0srjW1fQDJcHU0SyZIs7NM7dAdnSnSys8oeU=', 'tj1BZ0TnCYv57CyqWWqTvCRo43+ChLpl7MBhcRvLqhg=',
  'I2ED8DqAMa6PR/kFm/jeOFZM2/6+3eSll9UPiYCqZTs=', '0gZP3XD2mC3MUWuG2dXFauqTlBfGJLLkeMCyneVPhHQ='];
export const OJ_CERTS = [
  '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',
];
const PIVOT = /^https:\/\/ec\.europa\.eu\/tools\/lotl\/eu-lotl-pivot-(\d{1,6})\.xml$/;
const ojKey = u => { const m = /eli\/C\/(\d{4})\/(\d+)\/oj/i.exec(u) || /OJ[.:]C_\.?(\d{4})\.?0*(\d+)/i.exec(u); return m ? m[1] + '/' + +m[2] : null; };
const isOj = u => /eur-lex\.europa\.eu|publications\.europa\.eu|data\.europa\.eu\/eli/i.test(u);

/* ---------- bytes ---------- */
const isBytes = b => b instanceof Uint8Array;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const enc = s => new TextEncoder().encode(s);
export function fromBase64(s) {
  const t = String(s).replace(/[\t\n\r ]+/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(t)) fail('bad-base64', 'A list holds text that is not Base64 where Base64 is expected.');
  const bin = atob(t), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const toBase64 = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const sha256 = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

/* ---------- XML reader ----------
   Enough of XML 1.0 with namespaces for trusted lists, and strict: UTF-8 only; no DOCTYPE (so no external entities and
   no entity expansion); the five predefined entities and character references; CDATA; comments and processing
   instructions kept apart; line ends normalised (XML 1.0, 2.11); attribute values normalised for CDATA attributes
   (3.3.3); repeated attributes and undeclared prefixes refused. Node: { type: 'el' | 'text' | 'pi' | 'comment', ... }. */
const NAME = /[A-Za-z_\u00C0-\uFFFF][-A-Za-z0-9._\u00B7\u00C0-\uFFFF]*(?::[A-Za-z_\u00C0-\uFFFF][-A-Za-z0-9._\u00B7\u00C0-\uFFFF]*)?/y;
const badXml = what => fail('bad-xml', 'The list is not well-formed XML (' + what + ').');
function decodeRefs(s) {
  return s.replace(/&([^;&\s]{0,12});/g, (m, r) => {
    if (r === 'lt') return '<'; if (r === 'gt') return '>'; if (r === 'amp') return '&'; if (r === 'quot') return '"'; if (r === 'apos') return "'";
    const n = /^#x([0-9A-Fa-f]{1,6})$/.exec(r) ? parseInt(r.slice(2), 16) : /^#([0-9]{1,7})$/.test(r) ? +r.slice(1) : -1;
    if (n === 0x9 || n === 0xA || n === 0xD || (n >= 0x20 && n <= 0xD7FF) || (n >= 0xE000 && n <= 0xFFFD) || (n >= 0x10000 && n <= 0x10FFFF)) return String.fromCodePoint(n);
    return badXml('unknown entity or character reference');
  });
}
const checkAmp = s => { if (/&(?![a-zA-Z]+;|#[0-9]+;|#x[0-9A-Fa-f]+;)/.test(s)) badXml('a bare &'); return s; };
export function parseXml(input) {
  let s;
  if (isBytes(input)) {
    if (input.length > MAX_LIST) fail('too-large', 'The list is larger than ' + MAX_LIST + ' bytes.');
    try { s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(input); } catch { badXml('not UTF-8'); }
  } else if (typeof input === 'string') { if (input.length > MAX_LIST) fail('too-large', 'The list is too large.'); s = input.replace(/^\uFEFF/, ''); }
  else fail('bad-bytes', 'parseXml needs a Uint8Array or a string.');
  s = s.replace(/\r\n?/g, '\n');
  if (/[\0-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/.test(s)) badXml('a character XML does not allow');
  const doc = { type: 'doc', children: [] };
  let i = 0, cur = doc, depth = 0, root = null, nsCount = 0;
  const decl = /^<\?xml\s([^?]*)\?>/.exec(s);
  if (decl) {
    const e = /encoding\s*=\s*["']([^"']*)["']/.exec(decl[1]);
    if (e && !/^utf-?8$/i.test(e[1])) badXml('an encoding other than UTF-8');
    i = decl[0].length;
  }
  const top = new Map([['xml', XML_NS]]), scopeOf = el => el.type === 'el' ? el.scope : top;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt !== i) {
      const t = s.slice(i, lt < 0 ? s.length : lt);
      if (cur === doc) { if (/\S/.test(t)) badXml('text outside the root element'); }
      else { if (t.includes(']]>')) badXml(']]> in text'); cur.children.push({ type: 'text', data: decodeRefs(checkAmp(t)) }); }
      if (lt < 0) break;
      i = lt; continue;
    }
    if (s.startsWith('<!--', i)) {
      const e = s.indexOf('-->', i + 4); if (e < 0) badXml('an unclosed comment');
      if (s.slice(i + 4, e).includes('--')) badXml('-- inside a comment');
      cur.children.push({ type: 'comment' }); i = e + 3; continue;
    }
    if (s.startsWith('<![CDATA[', i)) {
      if (cur === doc) badXml('CDATA outside the root element');
      const e = s.indexOf(']]>', i + 9); if (e < 0) badXml('an unclosed CDATA section');
      cur.children.push({ type: 'text', data: s.slice(i + 9, e) }); i = e + 3; continue;
    }
    if (s.startsWith('<!', i)) fail('bad-xml', 'The list has a DOCTYPE or other declaration, which is not allowed.');
    if (s.startsWith('<?', i)) {
      const e = s.indexOf('?>', i + 2); if (e < 0) badXml('an unclosed processing instruction');
      const m = /^([A-Za-z_][-A-Za-z0-9._]*)(?:\s+([\s\S]*))?$/.exec(s.slice(i + 2, e));
      if (!m || /^xml$/i.test(m[1])) badXml('a bad processing instruction');
      cur.children.push({ type: 'pi', target: m[1], data: m[2] || '' }); i = e + 2; continue;
    }
    if (s[i + 1] === '/') {
      NAME.lastIndex = i + 2; const m = NAME.exec(s);
      if (!m || cur === doc || m[0] !== cur.name) badXml('a closing tag that does not match');
      let j = i + 2 + m[0].length; while (/\s/.test(s[j] || '')) j++;
      if (s[j] !== '>') badXml('a bad closing tag');
      i = j + 1; cur = cur.parent; depth--; continue;
    }
    /* start tag */
    NAME.lastIndex = i + 1; const m = NAME.exec(s);
    if (!m) badXml('a bad element name');
    if (cur === doc && root) badXml('a second root element');
    let j = i + 1 + m[0].length;
    const raw = [];
    for (;;) {
      const ws = /\s*/y; ws.lastIndex = j; const w = ws.exec(s)[0]; j += w.length;
      if (s[j] === '>' || s.startsWith('/>', j)) break;
      if (!w) badXml('attributes not separated by space');
      NAME.lastIndex = j; const a = NAME.exec(s); if (!a) badXml('a bad attribute name');
      j += a[0].length; while (/\s/.test(s[j] || '')) j++;
      if (s[j] !== '=') badXml('an attribute without a value'); j++; while (/\s/.test(s[j] || '')) j++;
      const q = s[j]; if (q !== '"' && q !== "'") badXml('an unquoted attribute value');
      const e = s.indexOf(q, j + 1); if (e < 0) badXml('an unclosed attribute value');
      const v = s.slice(j + 1, e); if (v.includes('<')) badXml('< in an attribute value');
      /* CDATA attribute normalisation: each literal white-space character becomes a space; references are kept */
      raw.push([a[0], decodeRefs(checkAmp(v).replace(/[\t\n]/g, ' '))]); j = e + 1;
    }
    const selfClose = s.startsWith('/>', j);
    i = j + (selfClose ? 2 : 1);
    const seen = new Set();
    for (const [n] of raw) { if (seen.has(n)) badXml('an attribute repeated'); seen.add(n); }
    /* namespace scope: shared with the parent unless this element declares one (review of task 6, finding 1: a copy
       per element let N declarations times M elements exhaust memory); declarations are capped */
    const declared = new Map();
    for (const [n, v] of raw) {
      if (n === 'xmlns') declared.set('', v);
      else if (n.startsWith('xmlns:')) {
        const p = n.slice(6); if (!v || p === 'xmlns' || (p === 'xml') !== (v === XML_NS)) badXml('a bad namespace declaration');
        declared.set(p, v);
      }
    }
    if (declared.size > MAX_NS_ELEMENT || (nsCount += declared.size) > MAX_NS_DOC) badXml('too many namespace declarations');
    const scope = declared.size ? new Map([...scopeOf(cur), ...declared]) : scopeOf(cur);
    const split = q => { const k = q.indexOf(':'); return k < 0 ? ['', q] : [q.slice(0, k), q.slice(k + 1)]; };
    const [prefix, local] = split(m[0]);
    if (prefix && !scope.has(prefix)) badXml('an undeclared prefix');
    const attrs = [], keys = new Set();
    for (const [n, v] of raw) {
      if (n === 'xmlns' || n.startsWith('xmlns:')) continue;
      const [p, l] = split(n);
      if (p && !scope.has(p)) badXml('an undeclared prefix');
      const ns = p ? scope.get(p) : '';
      if (keys.has(ns + ' ' + l)) badXml('an attribute repeated'); keys.add(ns + ' ' + l);
      attrs.push({ name: n, prefix: p, local: l, ns, value: v });
    }
    const el = { type: 'el', name: m[0], prefix, local, ns: scope.get(prefix) || '', attrs, declared, scope, children: [], parent: cur };
    cur.children.push(el);
    if (cur === doc) root = el;
    if (!selfClose) { if (++depth > MAX_DEPTH) badXml('nesting too deep'); cur = el; }
  }
  if (cur !== doc) badXml('an unclosed element');
  if (!root) badXml('no root element');
  doc.root = root;
  return doc;
}
const elements = n => n.children.filter(c => c.type === 'el');
const child = (n, ns, local) => n && elements(n).find(c => c.local === local && (ns === null || c.ns === ns));
const childrenOf = (n, ns, local) => n ? elements(n).filter(c => c.local === local && (ns === null || c.ns === ns)) : [];
const path = (n, ns, ...locals) => { for (const l of locals) n = child(n, ns, l); return n; };
/* the text of an element (its descendants' text, in order), trimmed */
function textOf(n) { if (!n) return ''; const out = []; const walk = x => { for (const c of x.children) { if (c.type === 'text') out.push(c.data); else if (c.type === 'el') walk(c); } }; walk(n); return out.join('').trim(); }
const attr = (el, local) => { const a = el.attrs.find(x => x.local === local && x.ns === ''); return a ? a.value : null; };

/* ---------- Exclusive XML Canonicalization 1.0, without comments ----------
   Of a document or an element, leaving out `skip` (the enveloped signature). Written from the W3C recommendation
   (xml-exc-c14n, 2002) and Canonical XML 1.0; the same steps as Gloss's excC14n. Checked against xmllint --exc-c14n
   and lxml (tests and README). */
const escText = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const escAttr = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');
const byOrd = (a, b) => a < b ? -1 : a > b ? 1 : 0;   /* by UTF-16 code unit; names and URIs here are ASCII in practice */
export function excC14n(node, skip = null, inclusive = []) {
  const out = [];
  const walk = (n, rendered) => {
    if (n === skip) return;
    if (n.type === 'text') { out.push(escText(n.data)); return; }
    if (n.type === 'pi') { out.push('<?' + n.target + (n.data ? ' ' + n.data : '') + '?>'); return; }
    if (n.type !== 'el') return;
    const used = new Set([n.prefix, ...n.attrs.filter(a => a.prefix && a.prefix !== 'xml').map(a => a.prefix)]);
    for (const p of inclusive) if (n.scope.has(p) || (p === '' && n.scope.has(''))) used.add(p);
    const here = new Map(rendered), decl = [];
    for (const p of [...used].sort(byOrd)) {
      const uri = n.scope.get(p) || '';
      if ((rendered.get(p) || '') === uri && (p !== '' || rendered.has('') || uri === '')) continue;
      if (p !== '' && !uri) continue;
      decl.push(p ? ' xmlns:' + p + '="' + escAttr(uri) + '"' : ' xmlns="' + escAttr(uri) + '"'); here.set(p, uri);
    }
    const attrs = [...n.attrs].sort((a, b) => byOrd(a.ns, b.ns) || byOrd(a.local, b.local));
    out.push('<' + n.name + decl.join('') + attrs.map(a => ' ' + a.name + '="' + escAttr(a.value) + '"').join('') + '>');
    for (const c of n.children) walk(c, here);
    out.push('</' + n.name + '>');
  };
  if (node.type === 'doc') {
    let seen = false;
    for (const c of node.children) {
      if (c.type === 'el') { walk(c, new Map()); seen = true; }
      else if (c.type === 'pi') out.push(seen ? '\n' : '', '<?' + c.target + (c.data ? ' ' + c.data : '') + '?>', seen ? '' : '\n');
    }
  } else walk(node, new Map());
  return out.join('');
}

/* ---------- certificates (only what the list checks need: names, key, key type) ---------- */
function readNode(b, off, end) {
  if (off + 2 > end) fail('bad-certificate', 'A certificate in a list is cut short.');
  const tag = b[off]; let i = off + 1, len = b[i++];
  if ((tag & 0x1f) === 0x1f) fail('bad-certificate', 'A certificate in a list uses a tag this version cannot read.');
  if (len & 0x80) {
    const n = len & 0x7f; if (!n || n > 4 || i + n > end) fail('bad-certificate', 'A certificate in a list has a bad length.');
    if (b[i] === 0) fail('bad-certificate', 'A certificate in a list has a length that is not minimal.');
    len = 0; for (let k = 0; k < n; k++) len = len * 256 + b[i++];
    if (len < 128) fail('bad-certificate', 'A certificate in a list has a length that is not minimal.');
  }
  if (i + len > end) fail('bad-certificate', 'A certificate in a list is cut short.');
  return { tag, off, body: i, end: i + len };
}
const kidsOf = (b, n) => { const out = []; for (let p = n.body; p < n.end;) { const k = readNode(b, p, n.end); out.push(k); p = k.end; } return out; };
const oidText = v => { const out = [Math.floor(v[0] / 40), v[0] % 40]; let x = 0; for (let k = 1; k < v.length; k++) { x = x * 128 + (v[k] & 127); if (!(v[k] & 128)) { out.push(x); x = 0; } } return out.join('.'); };
const KEY = { rsa: '1.2.840.113549.1.1.1', pss: '1.2.840.113549.1.1.10', ec: '1.2.840.10045.2.1' };
const CURVES = { '1.2.840.10045.3.1.7': 'P-256', '1.3.132.0.34': 'P-384', '1.3.132.0.35': 'P-521' };
/* DER bytes -> { der, subject, issuer, spki (DER of each), keyOid, curve } */
export function readCertificate(der) {
  if (!isBytes(der) || der.length < 16 || der.length > 64 * 1024) fail('bad-certificate', 'A certificate in a list has a bad size.');
  const top = readNode(der, 0, der.length);
  if (top.tag !== 0x30 || top.end !== der.length) fail('bad-certificate', 'A certificate in a list is not one DER certificate.');
  const [tbsN] = kidsOf(der, top);
  if (!tbsN || tbsN.tag !== 0x30) fail('bad-certificate', 'A certificate in a list is not built as expected.');
  const t = kidsOf(der, tbsN), k = t[0] && t[0].tag === 0xa0 ? 1 : 0;
  const [, , issuer, , subject, spki] = t.slice(k);
  if (!spki || spki.tag !== 0x30 || subject.tag !== 0x30 || issuer.tag !== 0x30) fail('bad-certificate', 'A certificate in a list is not built as expected.');
  const algN = kidsOf(der, kidsOf(der, spki)[0] || fail('bad-certificate', 'A certificate in a list has no key.'));
  if (!algN[0] || algN[0].tag !== 0x06) fail('bad-certificate', 'A certificate in a list has a bad key type.');
  const keyOid = oidText(der.subarray(algN[0].body, algN[0].end));
  const curve = keyOid === KEY.ec && algN[1] && algN[1].tag === 0x06 ? CURVES[oidText(der.subarray(algN[1].body, algN[1].end))] || null : null;
  const raw = n => der.slice(n.off, n.end);
  return { der: der.slice(), subject: raw(subject), issuer: raw(issuer), spki: raw(spki), keyOid, curve };
}
/* RSA-PSS keys (id-RSASSA-PSS) are imported by WebCrypto only as rsaEncryption: rewrite the algorithm, keep the key */
function rsaSpki(c) {
  if (c.keyOid !== KEY.pss) return c.spki;
  const top = readNode(c.spki, 0, c.spki.length), [, bits] = kidsOf(c.spki, top);
  const algo = Uint8Array.from([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const body = new Uint8Array(algo.length + bits.end - bits.off); body.set(algo); body.set(c.spki.subarray(bits.off, bits.end), algo.length);
  const len = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
  return Uint8Array.from([0x30, ...len, ...body]);
}

/* ---------- XML signature of a list (enveloped, exclusive canonicalisation; XAdES) ---------- */
const XML_DIGEST = { 'http://www.w3.org/2001/04/xmlenc#sha256': 'SHA-256', 'http://www.w3.org/2001/04/xmldsig-more#sha384': 'SHA-384',
  'http://www.w3.org/2001/04/xmlenc#sha512': 'SHA-512', 'http://www.w3.org/2000/09/xmldsig#sha1': 'SHA-1' };
const XML_SIG = {
  'http://www.w3.org/2000/09/xmldsig#rsa-sha1': ['rsa', 'SHA-1'], 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256': ['rsa', 'SHA-256'],
  'http://www.w3.org/2001/04/xmldsig-more#rsa-sha384': ['rsa', 'SHA-384'], 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha512': ['rsa', 'SHA-512'],
  'http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256': ['ec', 'SHA-256'], 'http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384': ['ec', 'SHA-384'],
  'http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512': ['ec', 'SHA-512'], 'http://www.w3.org/2007/05/xmldsig-more#sha256-rsa-MGF1': ['pss', 'SHA-256'],
  'http://www.w3.org/2007/05/xmldsig-more#sha384-rsa-MGF1': ['pss', 'SHA-384'], 'http://www.w3.org/2007/05/xmldsig-more#sha512-rsa-MGF1': ['pss', 'SHA-512'],
};
/* SHA-1 is accepted as in Gloss (some lists were signed with it); README says so. */
async function xmlVerify(cert, alg, sig, data) {
  const [kind, hash] = XML_SIG[alg] || [];
  if (!kind) return false;
  try {
    if (kind === 'ec') {
      if (cert.keyOid !== KEY.ec || !cert.curve) return false;
      const key = await crypto.subtle.importKey('spki', cert.spki, { name: 'ECDSA', namedCurve: cert.curve }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'ECDSA', hash }, key, sig, data);
    }
    if (cert.keyOid !== KEY.rsa && cert.keyOid !== KEY.pss) return false;
    const name = kind === 'pss' ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5';
    const key = await crypto.subtle.importKey('spki', rsaSpki(cert), { name, hash }, false, ['verify']);
    return await crypto.subtle.verify(kind === 'pss' ? { name, saltLength: { 'SHA-256': 32, 'SHA-384': 48, 'SHA-512': 64 }[hash] } : { name }, key, sig, data);
  } catch { return false; }
}
/* every element of the document, in order */
function allElements(n, out = []) { for (const c of n.children) if (c.type === 'el') { out.push(c); allElements(c, out); } return out; }
/* Refuses (throws) unless the document's own signature (a ds:Signature child of the root) covers the whole list
   (a reference to "" with the enveloped transform) and is made by one of `certs` (readCertificate results).
   Returns { signer (the certificate that signed), signature (its element, which data reading skips) }. */
export async function checkListSignature(doc, certs) {
  const root = doc.root;
  const sigs = elements(root).filter(n => n.ns === DS && n.local === 'Signature');
  if (!sigs.length) fail('not-signed', 'The list is not signed.');
  if (sigs.length > 1) fail('signature-incomplete', 'The list has more than one signature at its top level.');
  const sigEl = sigs[0];
  const si = child(sigEl, DS, 'SignedInfo'), cm = child(si, DS, 'CanonicalizationMethod'), sm = child(si, DS, 'SignatureMethod'), sv = child(sigEl, DS, 'SignatureValue');
  if (!si || !cm || !sm || !sv) fail('signature-incomplete', 'The list\'s signature is incomplete.');
  const prefixes = el => { const inc = el && elements(el).find(n => n.local === 'InclusiveNamespaces'); return inc ? (attr(inc, 'PrefixList') || '').split(/\s+/).filter(Boolean).map(p => p === '#default' ? '' : p) : []; };
  if (attr(cm, 'Algorithm') !== EXC_C14N) fail('unsupported-method', 'The list\'s signature uses a canonicalisation this version cannot check.');
  const refs = childrenOf(si, DS, 'Reference');
  if (!refs.length || refs.length > 8) fail('signature-incomplete', 'The list\'s signature has no reference, or too many.');
  const everything = allElements(doc);
  let whole = false;
  for (const ref of refs) {
    const uri = attr(ref, 'URI'), trf = child(ref, DS, 'Transforms'), ts = childrenOf(trf, DS, 'Transform');
    const algs = ts.map(t => attr(t, 'Algorithm')), hash = XML_DIGEST[attr(child(ref, DS, 'DigestMethod') || si, 'Algorithm')];
    if (!hash || algs.some(a => a !== ENVELOPED && a !== EXC_C14N)) fail('unsupported-method', 'The list\'s signature uses a method this version cannot check.');
    const exc = ts.find(t => attr(t, 'Algorithm') === EXC_C14N);
    let target = null;
    if (uri === '' || uri === '#xpointer(/)') { target = doc; if (algs.includes(ENVELOPED)) whole = true; }
    else if (uri && uri[0] === '#' && uri.length > 1) {
      const hits = everything.filter(e => ['Id', 'ID', 'id'].some(k => attr(e, k) === uri.slice(1)));
      if (hits.length > 1) fail('signature-incomplete', 'The list\'s signature points to an identifier used twice.');
      target = hits[0] || null;
    }
    if (!target) fail('reference-missing', 'The list\'s signature points to something that is not in the list.');
    const c14n = excC14n(target, algs.includes(ENVELOPED) ? sigEl : null, prefixes(exc));
    const dv = child(ref, DS, 'DigestValue');
    if (!dv || !same(new Uint8Array(await crypto.subtle.digest(hash, enc(c14n))), fromBase64(textOf(dv)))) fail('changed', 'The list was changed after it was signed.');
  }
  if (!whole) fail('not-whole', 'The list\'s signature does not cover the whole list.');
  const signed = enc(excC14n(si, null, prefixes(cm))), value = fromBase64(textOf(sv)), alg = attr(sm, 'Algorithm');
  if (!XML_SIG[alg]) fail('unsupported-method', 'The list\'s signature uses a signature method this version cannot check.');
  for (const c of certs) if (await xmlVerify(c, alg, value, signed)) return { signer: c, signature: sigEl };
  fail('wrong-signer', 'The list is not signed by a certificate allowed to sign it.');
}

/* ---------- reading a list (only from the signed part: never from inside the signature element) ---------- */
function scheme(doc) {
  const root = doc.root;
  if (root.ns !== TSL || root.local !== 'TrustServiceStatusList') fail('not-a-list', 'The file is not a trusted list.');
  const si = child(root, TSL, 'SchemeInformation');
  if (!si) fail('not-a-list', 'The trusted list has no scheme information.');
  return si;
}
const certsIn = sdi => childrenOf(sdi, TSL, 'DigitalId').map(d => child(d, TSL, 'X509Certificate')).filter(Boolean).map(e => textOf(e)).filter(Boolean).slice(0, MAX_CERTS);
/* the pointers of the EU list: where each list is and which certificates may sign it */
function pointersOf(doc) {
  return childrenOf(path(scheme(doc), TSL, 'PointersToOtherTSL'), TSL, 'OtherTSLPointer').map(p => {
    const other = childrenOf(path(p, TSL, 'AdditionalInformation'), TSL, 'OtherInformation');
    const info = local => { for (const o of other) { const e = child(o, null, local); if (e) return textOf(e); } return ''; };
    const certs = [];
    for (const sdi of childrenOf(path(p, TSL, 'ServiceDigitalIdentities'), TSL, 'ServiceDigitalIdentity'))
      for (const b of certsIn(sdi)) { try { certs.push(readCertificate(fromBase64(b))); } catch { /* an unreadable certificate cannot sign */ } }
    return { url: textOf(child(p, TSL, 'TSLLocation')), country: info('SchemeTerritory'), mime: info('MimeType'), certs };
  });
}
const header = doc => {
  const si = scheme(doc);
  return { territory: textOf(child(si, TSL, 'SchemeTerritory')), sequence: textOf(child(si, TSL, 'TSLSequenceNumber')),
    issued: textOf(child(si, TSL, 'ListIssueDateTime')), nextUpdate: textOf(path(si, TSL, 'NextUpdate', 'dateTime')) || null };
};
const timeOf = s => { const t = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null; };
/* one service instance (current or history): type, status, from when, and the certificates of its identity */
function instance(el) {
  const certs = [];
  for (const b of certsIn(child(el, TSL, 'ServiceDigitalIdentity'))) { try { certs.push(fromBase64(b)); } catch { /* skipped, as unreadable */ } }
  return { type: textOf(child(el, TSL, 'ServiceTypeIdentifier')), status: textOf(child(el, TSL, 'ServiceStatus')),
    start: textOf(child(el, TSL, 'StatusStartingTime')), startMs: timeOf(textOf(child(el, TSL, 'StatusStartingTime'))),
    name: textOf(child(path(el, TSL, 'ServiceName'), TSL, 'Name')), certs };
}
/* the qualified timestamp services of a national list: any service that is, or ever was, of type QTST */
function timestampServices(doc, country, listIssued) {
  const out = [];
  for (const tsp of childrenOf(path(doc.root, TSL, 'TrustServiceProviderList'), TSL, 'TrustServiceProvider')) {
    const tspName = textOf(child(path(tsp, TSL, 'TSPInformation', 'TSPName'), TSL, 'Name'));
    for (const s of childrenOf(path(tsp, TSL, 'TSPServices'), TSL, 'TSPService')) {
      const info = child(s, TSL, 'ServiceInformation'); if (!info) continue;
      const now = instance(info), history = childrenOf(path(s, TSL, 'ServiceHistory'), TSL, 'ServiceHistoryInstance').map(instance);
      if (now.type !== QTST && !history.some(h => h.type === QTST)) continue;
      out.push({ country, tsp: tspName, name: now.name, type: now.type, status: now.status, start: now.start, startMs: now.startMs, certs: now.certs,
        history: history.map(({ type, status, start, startMs, certs }) => ({ type, status, start, startMs, certs })), listIssued });
    }
  }
  return out;
}

/* ---------- the EU list, anchored in the Official Journal ---------- */
/* eu: the EU list's bytes. opts.pivots: { url: bytes } of the pivot lists it names (the caller fetches them).
   opts.anchor: { url, name, certs (Base64) }, replaced only by tests. Returns { oj, pivots, newer, issued, sequence,
   nextUpdate, pointers }; throws TrustListError. As Gloss's anchorLotl: the pivots named above the Official Journal
   notice are followed oldest first, each signed by the certificates the one before named. */
export async function checkEuList(eu, opts = {}) {
  const anchor = opts.anchor || { url: OJ_URL, name: OJ_NAME, certs: OJ_CERTS };
  const pivots = opts.pivots || {};
  const lotl = parseXml(eu), si = scheme(lotl);
  const uris = childrenOf(child(si, TSL, 'SchemeInformationURI'), TSL, 'URI').map(textOf);
  const at = uris.findIndex(u => isOj(u) && ojKey(u) === ojKey(anchor.url));
  if (at < 0) fail('oj-unknown', 'The EU list no longer refers to the Official Journal notice this version knows (' + anchor.name + '); a newer version is needed.', { newer: true });
  const newer = uris.slice(0, at).some(isOj);
  const named = uris.slice(0, at).filter(u => /\.xml$/i.test(u)).reverse();   /* listed newest first */
  if (named.length > MAX_PIVOTS) fail('pivot-address', 'The EU list names too many key changes.');
  let certs = anchor.certs.map(b => readCertificate(fromBase64(b)));
  for (const url of named) {
    const m = PIVOT.exec(url);
    if (!m) fail('pivot-address', 'The EU list names a key change at an unexpected address (' + url + ').', { url });
    if (!Object.hasOwn(pivots, url)) fail('pivot-missing', 'Key change ' + m[1] + ' was not supplied.', { url });
    const p = parseXml(pivots[url]);
    try { await checkListSignature(p, certs); }
    catch (e) { fail('pivot-failed', 'Key change ' + m[1] + ' failed its signature check: ' + e.message, { url, reason: e.code }); }
    const eus = pointersOf(p).filter(q => q.country === 'EU' && /xml/i.test(q.mime));
    if (!eus.some(q => q.url === LOTL_URL)) fail('moved', 'The EU list has moved to a new address; a newer version is needed.', { newer: true });
    certs = eus.flatMap(q => q.certs);
  }
  const { signature } = await checkListSignature(lotl, certs);
  void signature;
  const h = header(lotl);
  if (h.territory && h.territory !== 'EU') fail('not-a-list', 'The list given as the EU list is not the EU list.');
  return { oj: anchor.name, pivots: named.length, newer, issued: h.issued, sequence: h.sequence, nextUpdate: h.nextUpdate, pointers: pointersOf(lotl) };
}

/* A national list, checked against the pointer the (checked) EU list holds for it. Returns { country, url, issued,
   sequence, nextUpdate, services }; throws TrustListError. */
export async function checkNationalList(bytes, pointer) {
  if (!pointer || !pointer.certs || !pointer.certs.length) fail('not-named', 'The EU list names no certificate for this list.');
  const doc = parseXml(bytes);
  await checkListSignature(doc, pointer.certs);
  const h = header(doc);
  if (h.territory !== pointer.country) fail('wrong-country', 'The list is for ' + h.territory + ', not for ' + pointer.country + ' as the EU list says.');
  return { country: pointer.country, url: pointer.url, issued: h.issued, sequence: h.sequence, nextUpdate: h.nextUpdate, services: timestampServices(doc, pointer.country, h.issued) };
}

/* Everything at once. input: { eu (bytes), pivots ({ url: bytes }), national ({ url: bytes }, keyed by the address
   the EU list gives), anchor (tests only) }. A national list keyed by an address the EU list does not name is refused
   ('not-named'); one that fails is reported in `lists` and gives no services. Returns { eu, lists: [{ country, url,
   ok, code, issued }], services (qualified timestamp services) }. Throws only if the EU list itself fails. */
export async function readTrustLists(input) {
  const eu = await checkEuList(input.eu, { pivots: input.pivots, anchor: input.anchor });
  const byUrl = new Map();
  for (const p of eu.pointers) if (p.url && p.country !== 'EU' && /xml/i.test(p.mime)) {
    if (!byUrl.has(p.url)) byUrl.set(p.url, p);
    else byUrl.get(p.url).ambiguous = true;   /* two pointers, one address: refused below */
  }
  const lists = [], services = [];
  for (const url of Object.keys(input.national || {})) {
    const p = byUrl.get(url);
    if (!p) { lists.push({ country: null, url, ok: false, code: 'not-named' }); continue; }
    if (p.ambiguous) { lists.push({ country: p.country, url, ok: false, code: 'not-named' }); continue; }
    try {
      const r = await checkNationalList(input.national[url], p);
      lists.push({ country: r.country, url, ok: true, code: null, issued: r.issued, nextUpdate: r.nextUpdate });
      services.push(...r.services);
    } catch (e) { lists.push({ country: p.country, url, ok: false, code: e instanceof TrustListError ? e.code : 'bad-xml' }); }
  }
  return { eu: { oj: eu.oj, pivots: eu.pivots, newer: eu.newer, issued: eu.issued, sequence: eu.sequence, nextUpdate: eu.nextUpdate }, lists, services };
}

/* The state of a service at time t (milliseconds): the instance (current or history) whose status started last on or
   before t, with that instance's certificates (`certs`; a history instance usually lists none, as ETSI TS 119 612
   keeps one identity per service entry). Returns null if the service was not on the list yet at t. */
export function statusAt(service, t) {
  let best = null;
  for (const x of [{ type: service.type, status: service.status, startMs: service.startMs, start: service.start, certs: service.certs }, ...service.history])
    if (x.startMs !== null && x.startMs <= t && (!best || x.startMs > best.startMs)) best = x;
  return best;
}
/* helpers for the seal connection */
export const certificateKey = async der => { const c = readCertificate(der); return toBase64(c.subject) + ' ' + toBase64(await sha256(c.spki)); };
