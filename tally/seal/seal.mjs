/* Tally seal, tasks 1 to 4: canonical form, fingerprint, RFC 3161 request and response check (with the signature
   of the token, the link to the signer's certificate and the chain to a root the caller trusts), record ID.
   Plain JavaScript, no dependency. Runs in a browser and in Node 20 or later (both give TextEncoder and WebCrypto).
   This file makes no network call and reads no file. What is and is not checked: README.md.
   MIT licence, Copyright (c) 2026 Daniel Brady. */

export class SealError extends Error {
  /* code is stable, for tests and for the page to translate; message is plain English for logs */
  constructor(code, message) { super(message); this.name = 'SealError'; this.code = code; }
}
const fail = (code, message) => { throw new SealError(code, message); };

/* ---------- bytes ---------- */
const isBytes = b => b instanceof Uint8Array;
export function toHex(bytes) { let s = ''; for (const b of bytes) s += (b < 16 ? '0' : '') + b.toString(16); return s; }
export function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 || /[^0-9a-fA-F]/.test(hex)) fail('bad-hex', 'Not a hexadecimal string.');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
const concat = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/* ---------- canonical form (README, "Canonical form"): RFC 8785 (JCS) with a stricter input ---------- */
const MAX_DEPTH = 64;
function canon(v, depth) {
  if (depth > MAX_DEPTH) fail('canonical-depth', 'The record is nested too deeply (or refers to itself).');
  if (v === null) return 'null';
  if (v === true) return 'true';
  if (v === false) return 'false';
  if (typeof v === 'string') return canonString(v);
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) fail('canonical-number', 'A record cannot hold NaN or Infinity.');
    return Object.is(v, -0) ? '0' : String(v);   /* ECMAScript number-to-string, as RFC 8785 section 3.2.2.3 */
  }
  if (Array.isArray(v)) {
    const out = [];
    for (let i = 0; i < v.length; i++) {
      if (!(i in v)) fail('canonical-type', 'A list in the record has a gap.');
      out.push(canon(v[i], depth + 1));
    }
    return '[' + out.join(',') + ']';
  }
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) fail('canonical-type', 'A record may hold only plain objects, lists, text, numbers, true, false and null.');
    if (Object.getOwnPropertySymbols(v).length) fail('canonical-type', 'A record cannot have symbol keys.');
    const keys = Object.keys(v).sort();          /* sorts by UTF-16 code unit, as RFC 8785 section 3.2.3 */
    return '{' + keys.map(k => canonString(k) + ':' + canon(v[k], depth + 1)).join(',') + '}';
  }
  fail('canonical-type', 'A record cannot hold a value of type ' + typeof v + '.');
}
function canonString(s) {
  for (let i = 0; i < s.length; i++) {           /* refuse unpaired surrogates: they have no UTF-8 form */
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { const n = s.charCodeAt(i + 1); if (!(n >= 0xdc00 && n <= 0xdfff)) fail('canonical-text', 'The record holds damaged text.'); i++; }
    else if (c >= 0xdc00 && c <= 0xdfff) fail('canonical-text', 'The record holds damaged text.');
  }
  return JSON.stringify(s);                      /* the escapes of RFC 8785 section 3.2.2.2 */
}
export function canonicalText(record) { return canon(record, 0); }
export function canonicalBytes(record) { return new TextEncoder().encode(canonicalText(record)); }

/* ---------- fingerprint ---------- */
const HASHES = {
  'SHA-256': { oid: '2.16.840.1.101.3.4.2.1', len: 32 },
  'SHA-384': { oid: '2.16.840.1.101.3.4.2.2', len: 48 },
  'SHA-512': { oid: '2.16.840.1.101.3.4.2.3', len: 64 },
};
const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key)) ? table[key] : null;
const hashByOid = oid => Object.keys(HASHES).find(n => HASHES[n].oid === oid) || null;
const hashInfo = alg => own(HASHES, alg) || fail('bad-hash-name', 'Unknown hash: ' + alg + '. Use SHA-256, SHA-384 or SHA-512.');
export async function digest(alg, bytes) {
  hashInfo(alg);
  if (!isBytes(bytes)) fail('bad-bytes', 'digest needs a Uint8Array.');
  const subtle = globalThis.crypto && globalThis.crypto.subtle;   /* absent on a plain http page (not a secure context) */
  if (!subtle) fail('no-webcrypto', 'This page cannot make fingerprints: WebCrypto is not available here.');
  return new Uint8Array(await subtle.digest(alg, bytes));
}
/* The fingerprint of a record: SHA-256 (the short one shown to people) and SHA-512 (the one sent for stamping)
   of its canonical bytes. */
export async function fingerprint(record) {
  const bytes = canonicalBytes(record);
  const [sha256, sha512] = await Promise.all([digest('SHA-256', bytes), digest('SHA-512', bytes)]);
  return { sha256: toHex(sha256), sha512: toHex(sha512), bytes: bytes.length };
}

/* ---------- DER: write ---------- */
function derLen(n) {
  if (n < 0x80) return [n];
  const b = []; while (n > 0) { b.unshift(n & 0xff); n = Math.floor(n / 256); }
  return [0x80 | b.length, ...b];
}
const tlv = (tag, ...parts) => { const body = concat(parts); return concat([Uint8Array.from([tag, ...derLen(body.length)]), body]); };
function oidBytes(dotted) {
  const p = dotted.split('.').map(Number), out = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) { const b = [n & 0x7f]; for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) b.unshift(0x80 | (v & 0x7f)); out.push(...b); }
  return Uint8Array.from(out);
}
/* the content bytes of a positive INTEGER: no needless leading zero, a zero in front if the top bit is set */
function uintContent(bytes) {
  let i = 0; while (i < bytes.length - 1 && bytes[i] === 0) i++;
  const v = bytes.subarray(i);
  return v[0] & 0x80 ? concat([Uint8Array.of(0), v]) : v;
}
const stripZeros = bytes => { let i = 0; while (i < bytes.length - 1 && bytes[i] === 0) i++; return bytes.subarray(i); };

/* ---------- RFC 3161 request ---------- */
/* TimeStampReq ::= SEQUENCE { version INTEGER (1), messageImprint SEQUENCE { AlgorithmIdentifier, OCTET STRING },
     nonce INTEGER OPTIONAL, certReq BOOLEAN DEFAULT FALSE }
   opts: hash (Uint8Array, required), alg (default 'SHA-512'), nonce (Uint8Array, or false for none; default 8 random
   bytes), certReq (default true: ask the service to send its certificate with the token).
   Returns { der, nonce (Uint8Array or null), alg }. The request holds the hash and nothing else about the record. */
export function buildRequest(opts) {
  const alg = (opts && opts.alg) || 'SHA-512', info = hashInfo(alg), hash = opts && opts.hash;
  if (!isBytes(hash) || hash.length !== info.len) fail('bad-hash', 'The hash must be ' + info.len + ' bytes for ' + alg + '.');
  let nonce = opts.nonce;
  if (nonce === undefined) { nonce = globalThis.crypto.getRandomValues(new Uint8Array(8)); nonce[0] = (nonce[0] & 0x7f) | 0x01; }
  else if (nonce === false || nonce === null) nonce = null;
  else if (!isBytes(nonce) || !nonce.length || nonce.length > 32) fail('bad-nonce', 'The nonce must be 1 to 32 bytes.');
  const parts = [
    tlv(0x02, Uint8Array.of(1)),
    tlv(0x30, tlv(0x30, tlv(0x06, oidBytes(info.oid)), tlv(0x05)), tlv(0x04, hash)),
  ];
  if (nonce) parts.push(tlv(0x02, uintContent(nonce)));
  if (opts.certReq !== false) parts.push(tlv(0x01, Uint8Array.of(0xff)));
  return { der: tlv(0x30, ...parts), nonce: nonce ? stripZeros(nonce).slice() : null, alg };
}

/* ---------- DER: read (strict: definite lengths, low tag numbers, no bytes left over) ---------- */
function readNode(buf, at, end, depth) {
  if (depth > 32) fail('bad-der', 'The reply is nested too deeply.');
  if (at + 2 > end) fail('bad-der', 'The reply is cut short.');
  const tag = buf[at];
  if ((tag & 0x1f) === 0x1f) fail('bad-der', 'The reply uses a tag form that is not supported.');
  let len = buf[at + 1], body = at + 2;
  if (len === 0x80) fail('bad-der', 'The reply uses indefinite lengths, which DER does not allow.');
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n > 4 || body + n > end) fail('bad-der', 'The reply has a bad length.');
    len = 0; for (let i = 0; i < n; i++) len = len * 256 + buf[body + i];
    if (buf[body] === 0 || len < 0x80) fail('bad-der', 'The reply writes a length in a longer form than DER allows.');
    body += n;
  }
  if (body + len > end) fail('bad-der', 'The reply is cut short.');
  return { tag, start: at, body, end: body + len, depth };
}
function kids(buf, node) {
  if (!(node.tag & 0x20)) fail('bad-der', 'The reply is not built as expected.');
  const out = []; let at = node.body;
  while (at < node.end) { const k = readNode(buf, at, node.end, node.depth + 1); out.push(k); at = k.end; }
  return out;
}
const val = (buf, node) => buf.subarray(node.body, node.end);
const raw = (buf, node) => buf.subarray(node.start, node.end);
const want = (node, tag, what) => (node && node.tag === tag) ? node : fail('bad-reply', 'The reply is not a timestamp reply (' + what + ').');
function oidText(bytes) {
  if (!bytes.length) fail('bad-der', 'Empty object identifier.');
  const out = []; let v = 0, first = true;
  for (let i = 0; i < bytes.length; i++) {
    v = v * 128 + (bytes[i] & 0x7f);
    if (v > Number.MAX_SAFE_INTEGER) fail('bad-der', 'Object identifier too large.');
    if (!(bytes[i] & 0x80)) {
      if (first) { const a = Math.min(2, Math.floor(v / 40)); out.push(a, v - a * 40); first = false; } else out.push(v);
      v = 0;
    } else if (i === bytes.length - 1) fail('bad-der', 'Object identifier cut short.');
  }
  return out.join('.');
}
function smallInt(bytes) {
  if (!bytes.length || bytes.length > 4 || bytes[0] & 0x80) fail('bad-reply', 'The reply holds a number outside the expected range.');
  let n = 0; for (const b of bytes) n = n * 256 + b; return n;
}
function generalizedTime(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(?:\.(\d+))?Z$/.exec(s);
  if (!m) fail('bad-time', 'The reply states its time in a form that is not allowed.');
  const [y, mo, d, h, mi, sec] = m.slice(1, 7).map(Number), ms = m[7] ? Number((m[7] + '00').slice(0, 3)) : 0;
  const t = Date.UTC(y, mo - 1, d, h, mi, sec, ms), back = new Date(t);
  if (y < 1970 || back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h || back.getUTCMinutes() !== mi || back.getUTCSeconds() !== sec)
    fail('bad-time', 'The reply states a time that does not exist.');
  return t;
}

const OID = {
  signedData: '1.2.840.113549.1.7.2', tstInfo: '1.2.840.113549.1.9.16.1.4',
  contentType: '1.2.840.113549.1.9.3', messageDigest: '1.2.840.113549.1.9.4',
  essV1: '1.2.840.113549.1.9.16.2.12', essV2: '1.2.840.113549.1.9.16.2.47',
  rsaKey: '1.2.840.113549.1.1.1', ecKey: '1.2.840.10045.2.1',
};
/* signature algorithms accepted: RSA PKCS#1 v1.5 and ECDSA, with SHA-256, SHA-384 or SHA-512 (no SHA-1, no RSA-PSS) */
const SIGS = {
  '1.2.840.113549.1.1.1': { key: 'RSA', hash: null },   /* rsaEncryption: the hash is the signer's digest algorithm */
  '1.2.840.113549.1.1.11': { key: 'RSA', hash: 'SHA-256' }, '1.2.840.113549.1.1.12': { key: 'RSA', hash: 'SHA-384' },
  '1.2.840.113549.1.1.13': { key: 'RSA', hash: 'SHA-512' },
  '1.2.840.10045.4.3.2': { key: 'ECDSA', hash: 'SHA-256' }, '1.2.840.10045.4.3.3': { key: 'ECDSA', hash: 'SHA-384' },
  '1.2.840.10045.4.3.4': { key: 'ECDSA', hash: 'SHA-512' },
};
const CURVES = {
  '1.2.840.10045.3.1.7': { name: 'P-256', size: 32 }, '1.3.132.0.34': { name: 'P-384', size: 48 }, '1.3.132.0.35': { name: 'P-521', size: 66 },
};
const MIN_RSA_BITS = 2048;
const STATUS = ['granted', 'granted with changes', 'rejection', 'waiting', 'revocation warning', 'revocation notification'];
const MIN_RSA_EXPONENT = 65537;
/* CHECKED: always, on a pass. CHAIN_CHECKED: also, when the caller passes trusted roots (README, "Trust").
   NOT_CHECKED: what a pass with roots: false leaves open; with roots, the CHAIN_CHECKED items leave this list. */
export const CHECKED = ['status', 'imprint', 'nonce', 'time-format', 'signed-attributes-digest', 'signature', 'signer-certificate-link', 'key-strength'];
export const CHAIN_CHECKED = ['certificate-chain', 'timestamping-purpose', 'validity-at-time'];
export const NOT_CHECKED = ['certificate-chain', 'timestamping-purpose', 'validity-at-time', 'revocation', 'trusted-list', 'policy'];
const MAX_REPLY = 1 << 20;

/* ---------- keys and signatures (shared by the token and its certificates) ---------- */
/* The DER INTEGER content of a positive number in its one allowed form (no needless leading zero, not negative). */
function positiveInt(v, code, what) {
  if (!v.length || (v[0] & 0x80) || (v.length > 1 && v[0] === 0 && !(v[1] & 0x80))) fail(code, what + ' is not written in the one form DER allows.');
  const s = stripZeros(v);
  if (s.length === 1 && s[0] === 0) fail(code, what + ' is zero.');
  return s;
}
/* AlgorithmIdentifier of a signature: { key, hash } from SIGS, parameters absent or NULL. */
function sigAlgOf(buf, node, code) {
  const a = kids(buf, node);
  if (!a[0] || a[0].tag !== 0x06 || a.length > 2 || (a[1] && (a[1].tag !== 0x05 || a[1].end !== a[1].body))) fail(code, 'A signature is made in a way this version cannot check.');
  return own(SIGS, oidText(val(buf, a[0]))) || fail(code, 'A signature is made in a way this version cannot check.');
}
/* Imports the key of a SubjectPublicKeyInfo (DER bytes) for one kind of signature, refusing weak keys:
   RSA below 2048 bits or with a public exponent below 65537 (or even), and curves other than P-256, P-384, P-521. */
async function importVerifyKey(spki, kind, hash, who) {
  const top = readNode(spki, 0, spki.length, 0);
  if (top.tag !== 0x30 || top.end !== spki.length) fail('bad-certificate', 'The key of ' + who + ' cannot be read.');
  const [algN, bitsN] = kids(spki, top);
  const alg = kids(spki, want(algN, 0x30, 'key algorithm'));
  const keyOid = oidText(val(spki, want(alg[0], 0x06, 'key algorithm name')));
  let params, verify, label, size = 0;
  if (keyOid === OID.rsaKey && kind === 'RSA') {
    if (alg.length !== 2 || alg[1].tag !== 0x05 || alg[1].end !== alg[1].body) fail('bad-certificate', 'The key of ' + who + ' cannot be read.');
    const bits = val(spki, want(bitsN, 0x03, 'key bits'));
    if (bits[0] !== 0) fail('bad-certificate', 'The key of ' + who + ' cannot be read.');
    const body = bits.subarray(1), rsa = readNode(body, 0, body.length, 0);
    if (rsa.tag !== 0x30 || rsa.end !== body.length) fail('bad-certificate', 'The key of ' + who + ' cannot be read.');
    const ne = kids(body, rsa);
    if (ne.length !== 2 || ne[0].tag !== 0x02 || ne[1].tag !== 0x02) fail('bad-certificate', 'The key of ' + who + ' cannot be read.');
    const n = positiveInt(val(body, ne[0]), 'bad-certificate', 'The key of ' + who), e = positiveInt(val(body, ne[1]), 'bad-certificate', 'The key of ' + who);
    const nBits = n.length * 8 - Math.clz32(n[0]) + 24;
    let eVal = 0; for (const b of e) eVal = eVal * 256 + b;
    if (nBits < MIN_RSA_BITS) fail('weak-key', 'The key of ' + who + ' is shorter than ' + MIN_RSA_BITS + ' bits, which this version refuses.');
    if (eVal < MIN_RSA_EXPONENT || !(e[e.length - 1] & 1)) fail('weak-key', 'The key of ' + who + ' has a public exponent this version refuses (below 65537, or even).');
    params = { name: 'RSASSA-PKCS1-v1_5', hash }; verify = { name: 'RSASSA-PKCS1-v1_5' }; label = 'RSA-' + nBits;
  } else if (keyOid === OID.ecKey && kind === 'ECDSA') {
    const curve = alg[1] && alg[1].tag === 0x06 && alg.length === 2 ? own(CURVES, oidText(val(spki, alg[1]))) : null;
    if (!curve) fail('unsupported-signature', 'The key of ' + who + ' is on a curve this version cannot check.');
    params = { name: 'ECDSA', namedCurve: curve.name }; verify = { name: 'ECDSA', hash }; label = 'ECDSA ' + curve.name; size = curve.size;
  } else fail('unsupported-signature', 'The key of ' + who + ' does not fit the way it is used to sign.');
  let key;
  try { key = await globalThis.crypto.subtle.importKey('spki', spki, params, false, ['verify']); }
  catch { fail('bad-certificate', 'The key of ' + who + ' cannot be read.'); }
  return { key, verify, label, size };
}
/* WebCrypto wants ECDSA r and s side by side at fixed width, not the DER pair; each must be in its minimal form. */
function ecdsaRaw(sig, size) {
  const top = readNode(sig, 0, sig.length, 0);
  if (top.tag !== 0x30 || top.end !== sig.length) fail('bad-signature', 'A signature is damaged.');
  const rs = kids(sig, top);
  if (rs.length !== 2) fail('bad-signature', 'A signature is damaged.');
  const flat = new Uint8Array(size * 2);
  rs.forEach((n, i) => {
    if (n.tag !== 0x02) fail('bad-signature', 'A signature is damaged.');
    const v = positiveInt(val(sig, n), 'bad-signature', 'A signature number');
    if (v.length > size) fail('bad-signature', 'A signature is damaged.');
    flat.set(v, size * (i + 1) - v.length);
  });
  return flat;
}
/* true if signature (as written in DER) over data was made by the key in spki; throws for weak or unknown keys. */
async function verifyWith(spki, kind, hash, signature, data, who) {
  const k = await importVerifyKey(spki, kind, hash, who);
  const s = kind === 'ECDSA' ? ecdsaRaw(signature, k.size) : signature;
  try { return { ok: await globalThis.crypto.subtle.verify(k.verify, k.key, s, data), label: k.label }; }
  catch { return { ok: false, label: k.label }; }
}

/* ---------- signature and signer's certificate ---------- */
/* Checks that the token's signature was made by the key of one certificate carried inside the token, and that the
   signed attributes name that same certificate (ESS signing-certificate, RFC 5035 / RFC 2634).
   It does NOT check who that certificate belongs to: anyone can make a certificate. That is checkChain, below.
   si: the children of SignerInfo { version, sid, digestAlgorithm, [0] signedAttrs, signatureAlgorithm, signature }. */
async function checkSigner(der, si, certNodes, siAlg, attrs) {
  const subtle = globalThis.crypto.subtle;
  if (!certNodes.length) fail('no-certificate', 'The timestamp does not carry the certificate of its signer.');
  if (certNodes.length > 16) fail('bad-reply', 'The timestamp carries too many certificates.');

  /* which certificate the signed attributes name: its hash, in the first entry of the signing-certificate attribute */
  if (!attrs[OID.essV2] && !attrs[OID.essV1]) fail('no-signer-link', 'The signed part of the timestamp does not name the certificate of its signer.');
  let index = -1;
  for (const [node, v2] of [[attrs[OID.essV2], true], [attrs[OID.essV1], false]]) {
    if (!node) continue;
    const ids = kids(der, want(kids(der, want(node, 0x30, 'signing certificate'))[0], 0x30, 'signing certificate list'));
    const first = kids(der, want(ids[0], 0x30, 'signer id'));
    let alg = v2 ? 'SHA-256' : 'SHA-1', hashNode = first[0];   /* version 1 is SHA-1 by definition; version 2 defaults to SHA-256 */
    if (v2 && hashNode && hashNode.tag === 0x30) {
      alg = hashByOid(oidText(val(der, want(kids(der, hashNode)[0], 0x06, 'signer id hash name'))));
      if (!alg) fail('unsupported-hash', 'The timestamp names its signer with a hash this version cannot check.');
      hashNode = first[1];
    }
    const named = val(der, want(hashNode, 0x04, 'signer id hash'));
    let found = -1;
    for (let i = 0; i < certNodes.length; i++)
      if (same(new Uint8Array(await subtle.digest(alg, raw(der, certNodes[i]))), named)) { found = i; break; }
    if (found < 0 || (index >= 0 && found !== index)) fail('signer-mismatch', 'The certificate named in the signed part of the timestamp is not the one that came with it.');
    index = found;
  }

  /* Certificate ::= SEQUENCE { tbs SEQUENCE { [0] version?, serial, signature, issuer, validity, subject, spki, ... }, ... } */
  const tbs = kids(der, want(kids(der, certNodes[index])[0], 0x30, 'certificate body'));
  const o = (tbs[0] && tbs[0].tag === 0xa0) ? 1 : 0;
  const serial = want(tbs[o], 0x02, 'certificate serial'), issuer = want(tbs[o + 2], 0x30, 'certificate issuer');
  const spki = want(tbs[o + 5], 0x30, 'certificate key');

  /* the signer id (issuer and serial number) must be that certificate's */
  if (!si[1] || si[1].tag !== 0x30) fail('unsupported-signer', 'The timestamp names its signer in a form this version cannot check.');
  const sid = kids(der, si[1]);
  if (sid.length !== 2 || !same(raw(der, want(sid[0], 0x30, 'signer issuer')), raw(der, issuer)) || !same(raw(der, want(sid[1], 0x02, 'signer serial')), raw(der, serial)))
    fail('signer-mismatch', 'The timestamp was not signed by the certificate it names.');

  /* the signature, over the signed attributes written as a SET (RFC 5652 section 5.4) */
  const sig = sigAlgOf(der, want(si[4], 0x30, 'signature algorithm'), 'unsupported-signature');
  if (sig.hash && sig.hash !== siAlg) fail('unsupported-signature', 'The timestamp is signed in a way this version cannot check.');
  const signed = raw(der, si[3]).slice(); signed[0] = 0x31;
  const { ok, label } = await verifyWith(raw(der, spki), sig.key, siAlg, val(der, want(si[5], 0x04, 'signature')), signed, 'the timestamp\'s signer');
  if (!ok) fail('bad-signature', 'The signature of the timestamp does not match: it was changed, or not signed by the certificate inside it.');
  return {
    certificate: raw(der, certNodes[index]).slice(), index, key: label,
    hash: siAlg, link: attrs[OID.essV2] ? 'ess-v2' : 'ess-v1-sha1',
  };
}

/* ---------- certificates and the chain to a trusted root (task 4; README, "Trust") ---------- */
const X = { bc: '2.5.29.19', ku: '2.5.29.15', eku: '2.5.29.37', cn: '2.5.4.3' };
const KP_TIMESTAMPING = '1.3.6.1.5.5.7.3.8', KP_ANY = '2.5.29.37.0';
const PROCESSED = [X.bc, X.ku, X.eku];   /* the only extensions this version reads; any other marked critical is refused */
const KU = { digitalSignature: 0x80, nonRepudiation: 0x40, keyCertSign: 0x04 };   /* bits of the first KeyUsage byte */
const MAX_PATH = 6, MAX_ROOTS = 1000, MAX_VERIFY = 64;
const wantC = (node, tag, what) => (node && node.tag === tag) ? node : fail('bad-certificate', 'A certificate is not built as expected (' + what + ').');
function certTime(buf, node) {
  let s = ''; for (const b of val(buf, node)) s += String.fromCharCode(b);
  if (node.tag === 0x17 && /^\d{12}Z$/.test(s)) s = (Number(s.slice(0, 2)) < 50 ? '20' : '19') + s;   /* RFC 5280 4.1.2.5.1 */
  else if (node.tag !== 0x18 || !/^\d{14}Z$/.test(s)) fail('bad-certificate', 'A certificate states its dates in a form that is not allowed.');
  try { return generalizedTime(new TextEncoder().encode(s)); } catch { fail('bad-certificate', 'A certificate states a date that does not exist.'); }
}
/* Reads one X.509 certificate (DER bytes, its own buffer). Reads only what the chain check needs. */
/* Every constructed part of a certificate must be filled exactly by well-formed parts, the parts this file never
   reads too (names, the key): a certificate a strict reader such as OpenSSL cannot decode is refused here as well,
   so a bit changed in a certificate outside the signature is noticed (fix round, 28 November 2026). */
/* One primitive part, by its universal tag: the encodings a strict DER reader refuses. */
function primitiveOk(b, n) {
  const v = b.subarray(n.body, n.end);
  if (n.tag === 0x06) { if (!v.length || (v[v.length - 1] & 0x80)) return false; for (let i = 0; i < v.length; i++) if (v[i] === 0x80 && (i === 0 || !(v[i - 1] & 0x80))) return false; return true; }
  if (n.tag === 0x05) return v.length === 0;
  if (n.tag === 0x01) return v.length === 1;
  if (n.tag === 0x02) return v.length >= 1 && !(v.length > 1 && ((v[0] === 0 && !(v[1] & 0x80)) || (v[0] === 0xff && (v[1] & 0x80))));
  if (n.tag === 0x03) return v.length >= 1 && v[0] <= 7;
  return true;
}
function wholeDer(b, node) {
  if (node.tag & 0x20) { for (const k of kids(b, node)) wholeDer(b, k); }
  else if (!primitiveOk(b, node)) fail('bad-der', 'A part is not written as DER requires.');
}
function wholeCert(c, node) {
  try { wholeDer(c, node); }
  catch (e) { if (!(e instanceof SealError)) throw e; fail('bad-certificate', 'A certificate is damaged.'); }
}
/* Name ::= SEQUENCE OF SET OF SEQUENCE { type OID, value: a string type } */
const NAME_STRINGS = [0x0c, 0x12, 0x13, 0x14, 0x16, 0x1a, 0x1c, 0x1e];
function nameOk(c, name) {
  for (const rdn of kids(c, name)) {
    const atvs = rdn.tag === 0x31 ? kids(c, rdn) : [];
    if (!atvs.length) fail('bad-certificate', 'A certificate has a damaged name.');
    for (const atv of atvs) {
      const p = atv.tag === 0x30 ? kids(c, atv) : [];
      if (p.length !== 2 || p[0].tag !== 0x06 || !NAME_STRINGS.includes(p[1].tag)) fail('bad-certificate', 'A certificate has a damaged name.');
    }
  }
}
function parseCert(c) {
  const top = wantC(readNode(c, 0, c.length, 0), 0x30, 'certificate');
  if (top.end !== c.length) fail('bad-certificate', 'A certificate has extra bytes.');
  wholeCert(c, top);
  const [tbsN, algN, sigN, extra] = kids(c, top);
  if (extra) fail('bad-certificate', 'A certificate has unexpected parts.');
  const tbs = kids(c, wantC(tbsN, 0x30, 'body'));
  let i = 0, version = 1;
  if (tbs[0] && tbs[0].tag === 0xa0) { version = smallInt(val(c, wantC(kids(c, tbs[0])[0], 0x02, 'version'))) + 1; i = 1; }
  if (version > 3) fail('bad-certificate', 'A certificate has an unknown version.');
  const serial = wantC(tbs[i], 0x02, 'serial'), innerAlg = wantC(tbs[i + 1], 0x30, 'algorithm'), issuer = wantC(tbs[i + 2], 0x30, 'issuer');
  const validity = kids(c, wantC(tbs[i + 3], 0x30, 'validity')), subject = wantC(tbs[i + 4], 0x30, 'subject'), spki = wantC(tbs[i + 5], 0x30, 'key');
  if (validity.length !== 2) fail('bad-certificate', 'A certificate has a bad validity period.');
  nameOk(c, issuer); nameOk(c, subject);
  /* SubjectPublicKeyInfo ::= SEQUENCE { AlgorithmIdentifier { OID, parameters OPTIONAL }, BIT STRING } */
  const keyParts = kids(c, spki), keyAlg = keyParts[0] && keyParts[0].tag === 0x30 ? kids(c, keyParts[0]) : [];
  if (keyParts.length !== 2 || !keyAlg.length || keyAlg.length > 2 || keyAlg[0].tag !== 0x06 || keyParts[1].tag !== 0x03 || keyParts[1].end === keyParts[1].body || c[keyParts[1].body] > 7)
    fail('bad-certificate', 'A certificate has a damaged key.');
  if (!same(raw(c, innerAlg), raw(c, wantC(algN, 0x30, 'outer algorithm')))) fail('bad-certificate', 'A certificate names two different signature algorithms.');
  const sigBits = val(c, wantC(sigN, 0x03, 'signature'));
  if (sigBits[0] !== 0) fail('bad-certificate', 'A certificate\'s signature is not whole bytes.');
  const ext = {};
  for (const n of tbs.slice(i + 6)) {
    if (n.tag === 0x81 || n.tag === 0x82) continue;   /* issuer and subject unique ids: not used */
    if (n.tag !== 0xa3 || version !== 3) fail('bad-certificate', 'A certificate has unexpected parts.');
    for (const e of kids(c, wantC(kids(c, n)[0], 0x30, 'extensions'))) {
      const p = kids(c, wantC(e, 0x30, 'extension'));
      const id = oidText(val(c, wantC(p[0], 0x06, 'extension name')));
      let critical = false, k = 1;
      if (p[1] && p[1].tag === 0x01) {
        const b = val(c, p[1]);
        if (b.length !== 1 || (b[0] !== 0 && b[0] !== 0xff)) fail('bad-certificate', 'A certificate has a bad critical flag.');
        critical = b[0] === 0xff; k = 2;
      }
      if (p.length !== k + 1) fail('bad-certificate', 'A certificate has a bad extension.');
      if (Object.hasOwn(ext, id)) fail('bad-certificate', 'A certificate has the same extension twice.');
      ext[id] = { critical, value: val(c, wantC(p[k], 0x04, 'extension value')).slice() };
    }
  }
  /* basic constraints: { cA BOOLEAN DEFAULT FALSE, pathLen INTEGER OPTIONAL } */
  let ca = false, pathLen = null, ku = null, eku = null;
  if (ext[X.bc]) {
    const v = ext[X.bc].value, t = wantC(readNode(v, 0, v.length, 0), 0x30, 'basic constraints');
    if (t.end !== v.length) fail('bad-certificate', 'A certificate has bad basic constraints.');
    const b = kids(v, t); let j = 0;
    if (b[0] && b[0].tag === 0x01) { const x = val(v, b[0]); if (x.length !== 1 || x[0] !== 0xff) fail('bad-certificate', 'A certificate has bad basic constraints.'); ca = true; j = 1; }
    if (b[j]) { pathLen = smallInt(positiveIntOrZero(val(v, wantC(b[j], 0x02, 'path length')))); j++; }
    if (b.length !== j) fail('bad-certificate', 'A certificate has bad basic constraints.');
  }
  if (ext[X.ku]) {
    const v = ext[X.ku].value, t = wantC(readNode(v, 0, v.length, 0), 0x03, 'key usage');
    const bits = val(v, t);
    if (t.end !== v.length || bits.length < 2 || bits[0] > 7) fail('bad-certificate', 'A certificate has a bad key usage.');
    ku = bits[1];
  }
  if (ext[X.eku]) {
    const v = ext[X.eku].value, t = wantC(readNode(v, 0, v.length, 0), 0x30, 'extended key usage');
    if (t.end !== v.length) fail('bad-certificate', 'A certificate has a bad extended key usage.');
    eku = kids(v, t).map(n => oidText(val(v, wantC(n, 0x06, 'key purpose'))));
    if (!eku.length) fail('bad-certificate', 'A certificate has an empty extended key usage.');
  }
  return {
    der: c, tbs: raw(c, tbsN), alg: algN, signature: sigBits.subarray(1), serial: raw(c, serial),
    issuer: raw(c, issuer), subject: raw(c, subject), spki: raw(c, spki),
    notBefore: certTime(c, validity[0]), notAfter: certTime(c, validity[1]),
    version, ext, ca, pathLen, ku, eku, hasBc: !!ext[X.bc],
  };
}
function positiveIntOrZero(v) { return (v.length === 1 && v[0] === 0) ? v : positiveInt(v, 'bad-certificate', 'A number in a certificate'); }
/* The common name of a Name (DER), as text; '' if it has none or it is in a form not read here. From the file: escape before showing. */
function commonName(name) {
  try {
    const top = readNode(name, 0, name.length, 0);
    for (const rdn of kids(name, top)) for (const atv of kids(name, rdn)) {
      const [o, v] = kids(name, atv);
      if (o.tag !== 0x06 || oidText(val(name, o)) !== X.cn) continue;
      const b = val(name, v);
      if (v.tag === 0x0c) return new TextDecoder('utf-8', { fatal: true }).decode(b);
      if (v.tag === 0x13 || v.tag === 0x16) return String.fromCharCode(...b);
      if (v.tag === 0x1e && !(b.length % 2)) { let s = ''; for (let i = 0; i < b.length; i += 2) s += String.fromCharCode(b[i] * 256 + b[i + 1]); return s; }
      return '';
    }
  } catch { /* fall through */ }
  return '';
}

/* Checks the certificate path from the signer's certificate to one of the caller's trusted roots, at time t:
   each link's signature, every certificate's validity at t (the trusted root's too), CA status, key usage and path
   length on every issuer, no unknown critical extension, and the timestamping purpose on the signer.
   A trusted root is a name and a key: a certificate whose subject is the issuer named by the certificate below it
   (byte for byte) and whose key verifies that certificate's signature. The signer's own certificate may itself be
   a trusted root (an EU trusted list may name the timestamp unit's certificate directly).
   pool: the other certificates in the token (untrusted helpers). Returns { chain (DER list, signer first, the root
   last), anchorIndex }. Throws the first specific refusal found, 'untrusted' if no path reaches a trusted root. */
async function checkChain(signerDer, pool, roots, t) {
  const signer = parseCert(signerDer);
  const anchors = roots.map(r => { try { return parseCert(r.slice()); } catch (e) { if (e instanceof SealError) fail('bad-trust-anchor', 'A trusted root given to the check is not a readable certificate.'); throw e; } });
  const helpers = [];
  for (const p of pool) { try { helpers.push(parseCert(p)); } catch (e) { if (!(e instanceof SealError)) throw e; fail('bad-reply', 'A certificate in the timestamp cannot be read.'); } }   /* readResponse has refused these already */
  let firstError = null, broken = false, budget = MAX_VERIFY;
  const note = e => { if (!(e instanceof SealError)) throw e; if (!firstError) firstError = e; };

  const validate = (path, anchorIndex) => {   /* path: signer first, the trusted root last */
    for (const c of path) {
      if (t < c.notBefore || t > c.notAfter) fail('not-valid-at-time', 'A certificate in the chain was not valid at the time the timestamp states.');
      for (const id of Object.keys(c.ext)) if (c.ext[id].critical && !PROCESSED.includes(id)) fail('unsupported-critical-extension', 'A certificate in the chain has a critical extension this version cannot check.');
    }
    const s = path[0];
    if (!s.eku || !s.ext[X.eku].critical || s.eku.length !== 1 || s.eku[0] !== KP_TIMESTAMPING)
      fail('not-for-timestamping', 'The signer\'s certificate is not marked (critically, and only) for timestamping, as RFC 3161 requires.');
    if (s.ku !== null && !(s.ku & (KU.digitalSignature | KU.nonRepudiation))) fail('not-for-timestamping', 'The signer\'s certificate may not be used to sign.');
    let below = 0;   /* CA certificates between this issuer and the signer, not counting self-issued ones */
    for (let k = 1; k < path.length; k++) {
      const c = path[k];
      if (!c.hasBc || !c.ca) fail('not-a-ca', 'A certificate in the chain issues another but is not a certificate authority.');
      if (c.ku !== null && !(c.ku & KU.keyCertSign)) fail('not-a-ca', 'A certificate in the chain issues another but may not sign certificates.');
      if (c.pathLen !== null && below > c.pathLen) fail('path-too-long', 'The chain is longer than one of its authorities allows.');
      if (c.eku && !c.eku.includes(KP_TIMESTAMPING) && !c.eku.includes(KP_ANY)) fail('not-for-timestamping', 'An authority in the chain may not issue timestamping certificates.');
      if (!same(c.subject, c.issuer)) below++;
    }
    return { chain: path.map(c => c.der.slice()), anchorIndex };
  };
  const signs = async (issuer, child) => {   /* did issuer's key sign child? */
    if (budget-- <= 0) fail('untrusted', 'The chain is too tangled to check.');
    const sig = sigAlgOf(child.der, child.alg, 'unsupported-signature');
    if (!sig.hash) fail('unsupported-signature', 'A certificate in the chain is signed in a way this version cannot check.');
    return (await verifyWith(issuer.spki, sig.key, sig.hash, child.signature, child.tbs, 'a certificate in the chain')).ok;
  };
  const extend = async path => {
    const child = path[path.length - 1];
    for (let a = 0; a < anchors.length; a++) {
      if (!same(anchors[a].subject, child.issuer)) continue;
      try {
        if (!(await signs(anchors[a], child))) { broken = true; continue; }
        return validate([...path, anchors[a]], a);
      } catch (e) { note(e); }
    }
    if (path.length >= MAX_PATH) return null;
    for (const h of helpers) {
      if (!same(h.subject, child.issuer) || path.some(p => same(p.der, h.der)) || anchors.some(x => same(x.der, h.der))) continue;
      try {
        if (!(await signs(h, child))) { broken = true; continue; }
      } catch (e) { note(e); continue; }
      const r = await extend([...path, h]);
      if (r) return r;
    }
    return null;
  };
  for (let a = 0; a < anchors.length; a++)
    if (same(anchors[a].der, signer.der)) { try { return validate([signer], a); } catch (e) { note(e); } }
  const r = await extend([signer]);
  if (r) return r;
  if (firstError) throw firstError;
  if (broken) fail('chain-broken', 'A certificate in the chain was not signed by the authority it names.');
  fail('untrusted', 'The chain does not reach any of the trusted roots.');
}

/* The certificates a timestamp reply carries, for storing the chain and choosing roots: { der, subject, issuer
   (common names, from the file: escape before showing), notBefore, notAfter (ISO text) }. Checks nothing else. */
export function certificatesIn(der) {
  if (!isBytes(der) || der.length > MAX_REPLY) fail('bad-bytes', 'certificatesIn needs a reply (a Uint8Array up to 1 MB).');
  const top = want(readNode(der, 0, der.length, 0), 0x30, 'outer');
  const tokenNode = kids(der, top)[1];
  if (!tokenNode) fail('no-token', 'The reply holds no timestamp.');
  const ci = kids(der, want(tokenNode, 0x30, 'token'));
  const sd = kids(der, want(kids(der, want(ci[1], 0xa0, 'token content'))[0], 0x30, 'signed data'));
  const set = sd.slice(3).find(n => n.tag === 0xa0);
  return (set ? kids(der, set).filter(n => n.tag === 0x30) : []).slice(0, 16).map(n => {
    const c = parseCert(raw(der, n).slice());
    return { der: c.der, subject: commonName(c.subject), issuer: commonName(c.issuer), notBefore: new Date(c.notBefore).toISOString(), notAfter: new Date(c.notAfter).toISOString() };
  });
}

/* ---------- RFC 3161 response ---------- */
/* Reads a TimeStampResp and refuses it (throws SealError) unless every check in CHECKED passes, and, when trusted
   roots are given, every check in CHAIN_CHECKED too.
   expect: hash (Uint8Array, required: the hash that was sent), alg (default 'SHA-512'), nonce (the nonce buildRequest
   returned, or null if none was sent), roots (required: a list of trusted root certificates as DER Uint8Arrays,
   or false to check the token's own signature only; this module holds no trust list of its own).
   Returns { status, time (ISO text, UTC), timeMs, accuracyMs (or null), serial (hex), policy, alg, nonceChecked,
   certificates (how many came with the token), signer { certificate (DER bytes), index, key, hash, link }, trusted,
   chain (DER list, signer first, the trusted root last; null without roots), anchorIndex (which root; or null),
   token (the bytes to store), checked, notChecked }.
   With roots and a pass (trusted: true): the token was signed by a certificate that chains to one of the given
   roots, was valid at the stated time and is for timestamping. Revocation, the EU trusted list and the policy are
   NOT checked (notChecked). With roots: false, WHO signed is not checked at all: never show that as "verified". */
export async function readResponse(der, expect) {
  const alg = (expect && expect.alg) || 'SHA-512', info = hashInfo(alg);
  if (!expect || !isBytes(expect.hash) || expect.hash.length !== info.len) fail('bad-hash', 'readResponse needs the ' + alg + ' hash that was sent.');
  if (expect.nonce !== undefined && expect.nonce !== null && expect.nonce !== false && !(isBytes(expect.nonce) && expect.nonce.length))
    fail('bad-nonce', 'The nonce must be a Uint8Array (or false if none was sent).');
  const roots = expect.roots;
  if (roots !== false && !(Array.isArray(roots) && roots.length && roots.length <= MAX_ROOTS && roots.every(r => isBytes(r) && r.length <= MAX_REPLY)))
    fail('no-trust-anchors', 'readResponse needs the trusted roots (a list of 1 to ' + MAX_ROOTS + ' certificates), or roots: false to check the signature only.');
  if (!(globalThis.crypto && globalThis.crypto.subtle)) fail('no-webcrypto', 'This page cannot check timestamps: WebCrypto is not available here.');
  if (!isBytes(der)) fail('bad-bytes', 'readResponse needs a Uint8Array.');
  if (der.length > MAX_REPLY) fail('bad-reply', 'The reply is too large to be a timestamp.');
  der = der.slice();   /* our own copy: a caller changing its buffer during the awaits cannot change what is checked */

  const top = want(readNode(der, 0, der.length, 0), 0x30, 'outer');
  if (top.end !== der.length) fail('bad-der', 'The reply has extra bytes after its end.');
  const [statusInfo, tokenNode, extra] = kids(der, top);
  if (extra) fail('bad-reply', 'The reply has unexpected parts.');

  /* 1. status */
  const st = kids(der, want(statusInfo, 0x30, 'status'));
  const status = smallInt(val(der, want(st[0], 0x02, 'status number')));
  if (status > 1) fail('refused', 'The timestamp service refused the request (status ' + status + ': ' + (STATUS[status] || 'unknown') + ').');
  if (!tokenNode) fail('no-token', 'The timestamp service sent no timestamp.');

  /* token: ContentInfo { signedData, [0] SignedData { version, digestAlgorithms, encapContentInfo, [0] certificates, [1] crls, signerInfos } } */
  const ci = kids(der, want(tokenNode, 0x30, 'token'));
  if (oidText(val(der, want(ci[0], 0x06, 'token type'))) !== OID.signedData) fail('bad-reply', 'The timestamp is not signed data.');
  const sd = kids(der, want(kids(der, want(ci[1], 0xa0, 'token content'))[0], 0x30, 'signed data'));
  const encap = kids(der, want(sd[2], 0x30, 'content'));
  if (oidText(val(der, want(encap[0], 0x06, 'content type'))) !== OID.tstInfo) fail('not-a-timestamp', 'The reply is signed data but not a timestamp.');
  const eContentNode = want(kids(der, want(encap[1], 0xa0, 'content body'))[0], 0x04, 'content bytes');
  const eContent = val(der, eContentNode);
  const certSet = sd.slice(3).find(n => n.tag === 0xa0);
  const certNodes = certSet ? kids(der, certSet).filter(n => n.tag === 0x30) : [];
  const certificates = certNodes.length;
  /* every certificate the reply carries must be readable, the ones nothing relies on too: they are outside the
     signature, so one changed bit there is the only sign that the reply was altered on the way (fix round, 28 November 2026) */
  if (certificates > 16) fail('bad-reply', 'The timestamp carries too many certificates.');
  for (const n of certNodes) {
    try { parseCert(raw(der, n).slice()); }
    catch (e) { if (!(e instanceof SealError)) throw e; fail('bad-reply', 'A certificate in the timestamp cannot be read.'); }
  }
  wholeDer(der, top);   /* every other part well formed too, the parts not read below included */
  const signers = kids(der, want(sd[sd.length - 1], 0x31, 'signers'));
  if (signers.length !== 1) fail('bad-reply', 'A timestamp must have exactly one signer.');

  /* 5. the signed attributes must name this content: contentType = TSTInfo, messageDigest = hash of TSTInfo */
  const si = kids(der, want(signers[0], 0x30, 'signer'));
  /* version 1 goes with a signer named by issuer and serial number (RFC 5652 5.3); digest parameters absent or NULL */
  if (!si[0] || si[0].tag !== 0x02 || smallInt(val(der, si[0])) !== 1) fail('unsupported-signer', 'The timestamp names its signer in a form this version cannot check.');
  const siAlgN = kids(der, want(si[2], 0x30, 'signer hash'));
  if (siAlgN.length > 2 || (siAlgN[1] && (siAlgN[1].tag !== 0x05 || siAlgN[1].end !== siAlgN[1].body))) fail('unsupported-hash', 'The timestamp is signed with a hash this version cannot check.');
  const siAlg = hashByOid(oidText(val(der, want(kids(der, want(si[2], 0x30, 'signer hash'))[0], 0x06, 'signer hash name'))));
  if (!siAlg) fail('unsupported-hash', 'The timestamp is signed with a hash this version cannot check.');
  /* SignedData.version and digestAlgorithms are outside the signature; a strict reader refuses a reply where they are
     damaged or do not list the signer's hash, so this one does too */
  want(sd[0], 0x02, 'signed data version');
  const listed = kids(der, want(sd[1], 0x31, 'hash list')).map(n => {
    const p = kids(der, want(n, 0x30, 'hash list entry'));
    if (!p.length || p.length > 2 || (p[1] && p[1].tag !== 0x05)) fail('bad-reply', 'The timestamp lists a hash in a form this version cannot read.');
    return oidText(val(der, want(p[0], 0x06, 'hash name')));
  });
  if (!listed.includes(HASHES[siAlg].oid)) fail('bad-reply', 'The timestamp does not list the hash its signer used.');
  const attrs = {};
  for (const a of kids(der, want(si[3], 0xa0, 'signed attributes'))) {
    const [o, set] = kids(der, want(a, 0x30, 'attribute'));
    const id = oidText(val(der, want(o, 0x06, 'attribute name')));
    if (id in attrs) fail('bad-reply', 'A signed attribute appears twice.');
    const vs = kids(der, want(set, 0x31, 'attribute values'));
    if (vs.length !== 1) fail('bad-reply', 'A signed attribute has the wrong number of values.');
    attrs[id] = vs[0];
  }
  if (!attrs[OID.contentType] || oidText(val(der, want(attrs[OID.contentType], 0x06, 'content type attribute'))) !== OID.tstInfo)
    fail('content-mismatch', 'The signed part of the timestamp does not name a timestamp.');
  if (!attrs[OID.messageDigest] || !same(val(der, want(attrs[OID.messageDigest], 0x04, 'digest attribute')), await digest(siAlg, eContent)))
    fail('content-mismatch', 'The timestamp was changed after it was signed.');

  /* 6 and 7. the signature, by the key of the certificate that the signed attributes name */
  const signer = await checkSigner(der, si, certNodes, siAlg, attrs);

  /* TSTInfo ::= SEQUENCE { version, policy, messageImprint, serialNumber, genTime, accuracy?, ordering?, nonce?, [0] tsa?, [1] extensions? } */
  const tstTop = want(readNode(eContent, 0, eContent.length, 0), 0x30, 'timestamp details');
  if (tstTop.end !== eContent.length) fail('bad-der', 'The timestamp details have extra bytes.');
  const t = kids(eContent, tstTop);
  if (smallInt(val(eContent, want(t[0], 0x02, 'version'))) !== 1) fail('bad-reply', 'Unknown timestamp version.');
  const policy = oidText(val(eContent, want(t[1], 0x06, 'policy')));

  /* 2. imprint: the same hash, by the same algorithm, as was sent */
  const mi = kids(eContent, want(t[2], 0x30, 'imprint'));
  const miAlg = oidText(val(eContent, want(kids(eContent, want(mi[0], 0x30, 'imprint hash'))[0], 0x06, 'imprint hash name')));
  if (miAlg !== info.oid || !same(val(eContent, want(mi[1], 0x04, 'imprint bytes')), expect.hash))
    fail('imprint-mismatch', 'The timestamp is for a different record: its fingerprint is not the one that was sent.');

  const serial = toHex(stripZeros(val(eContent, want(t[3], 0x02, 'serial number'))));
  /* 4. time */
  const timeMs = generalizedTime(val(eContent, want(t[4], 0x18, 'time')));
  let accuracyMs = null, nonce = null;
  for (const n of t.slice(5)) {
    if ((n.tag === 0x30 && accuracyMs !== null) || (n.tag === 0x02 && nonce !== null)) fail('bad-reply', 'A part of the timestamp details appears twice.');
    if (n.tag === 0x30) {
      accuracyMs = 0;
      for (const a of kids(eContent, n)) {
        if (a.tag === 0x02) accuracyMs += smallInt(val(eContent, a)) * 1000;
        else if (a.tag === 0x80) accuracyMs += smallInt(val(eContent, a));
      }
    } else if (n.tag === 0x02) nonce = stripZeros(val(eContent, n));
  }
  /* 3. nonce: if one was sent, the same one must come back */
  const sent = expect.nonce ? stripZeros(expect.nonce) : null;
  if (sent && (!nonce || !same(nonce, sent))) fail('nonce-mismatch', 'The reply does not answer this request (its nonce differs).');

  /* 9 to 11. the chain to a trusted root, validity at the stated time, the timestamping purpose */
  const trust = roots === false ? null : await checkChain(signer.certificate, certNodes.filter((_, i) => i !== signer.index).map(n => raw(der, n).slice()), roots, timeMs);

  return {
    status: STATUS[status], time: new Date(timeMs).toISOString(), timeMs, accuracyMs, serial, policy, alg,
    nonceChecked: !!sent, certificates, signer, trusted: !!trust, chain: trust ? trust.chain : null,
    anchorIndex: trust ? trust.anchorIndex : null, token: raw(der, tokenNode).slice(),
    checked: [...CHECKED.filter(c => c !== 'nonce' || sent), ...(trust ? CHAIN_CHECKED : [])],
    notChecked: NOT_CHECKED.filter(c => !trust || !CHAIN_CHECKED.includes(c)),
  };
}

/* Checks a stored reply against the record itself: recomputes the fingerprint from the record, then readResponse.
   A record that differs by one character is refused with 'imprint-mismatch'. */
export async function checkStamp(record, der, opts) {
  const alg = (opts && opts.alg) || 'SHA-512';
  return readResponse(der, { hash: await digest(alg, canonicalBytes(record)), alg, nonce: opts && opts.nonce, roots: opts && opts.roots });
}

/* ---------- record ID (TA-ST-2) and installation code (Daniel, 18 November 2026; README, "Record ID") ---------- */
/* Crockford base 32: digits and capitals without I, L, O, U, so a code read aloud or typed cannot mix up 1/I/L or 0/O. */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(bytes, chars) {   /* the first chars*5 bits of bytes, most significant first */
  let out = '', acc = 0, bits = 0, i = 0;
  while (out.length < chars) {
    if (bits < 5) { acc = (acc << 8) | bytes[i++]; bits += 8; }
    bits -= 5; out += B32[(acc >> bits) & 31]; acc &= (1 << bits) - 1;
  }
  return out;
}
export const CODE_LENGTH = 26;                /* record code, form 2: 130 bits of the record's SHA-256 */
export const SHORT_CODE_LENGTH = 8;           /* record code, form 1 (sealed-file version 1): 40 bits; read only */
export const INSTALLATION_CODE_LENGTH = 24;   /* installation code: 120 random bits */
const INST_RE = new RegExp('^[' + B32 + ']{' + INSTALLATION_CODE_LENGTH + '}$');

/* The record code: the first 130 bits (form 2) or 40 bits (form 1, kept only to read version 1 files) of the SHA-256
   fingerprint of the record's canonical bytes. sha256: 64 hex characters or 32 bytes. Same record, same code.
   Why 130 bits (README, "Record ID"): across a billion records two codes repeat with a chance near 4 in 10^22, and
   making a record whose code equals another's takes about 2^130 tries; 40 bits failed both. */
export function recordCode(sha256, length = CODE_LENGTH) {
  const h = typeof sha256 === 'string' ? fromHex(sha256) : sha256;
  if (!isBytes(h) || h.length !== 32) fail('bad-fingerprint', 'The record code needs a SHA-256 fingerprint (32 bytes).');
  if (length !== CODE_LENGTH && length !== SHORT_CODE_LENGTH) fail('bad-code', 'A record code is 26 characters (or 8 in version 1 files).');
  return base32(h, length);
}

/* A new installation code: 120 bits from the system's secure random source, as 24 characters. It takes no input,
   so it cannot hold a name, an address, a machine name or anything else about the person or the computer. The app
   makes it once per installation, keeps it, and puts it inside each record it seals; it is sent nowhere else. */
export function newInstallationCode() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') fail('no-webcrypto', 'This page cannot make an installation code: no secure random source.');
  return base32(c.getRandomValues(new Uint8Array(15)), INSTALLATION_CODE_LENGTH);
}
export const isInstallationCode = s => typeof s === 'string' && INST_RE.test(s);

/* Check character: Luhn mod N with N = 32 over the date digits, the serial digits and the code (all in the Crockford
   alphabet). It catches every single wrong character and every swap of two neighbours except a few; it is for typing
   mistakes only, never security (the code itself is checked against the record). Mod 32 keeps the ID free of the
   symbols * ~ $ = that Crockford's own mod-37 check adds. */
function checkChar(s) {
  let factor = 2, sum = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    let a = factor * B32.indexOf(s[i]); factor = factor === 2 ? 1 : 2;
    sum += Math.floor(a / 32) + (a % 32);
  }
  return B32[(32 - (sum % 32)) % 32];
}
const group = s => s.match(/.{1,5}/g).join('-');

/* Form 2 (sealed-file version 2): TLY-YYYYMMDD-NNNN-CCCCC-CCCCC-CCCCC-CCCCC-CCCCC-CK, the 26-character code and one
   check character K in groups of five. Form 1 (version 1 files, read only): TLY-YYYYMMDD-NNNN-CCCCCCCC.
   date: 'YYYY-MM-DD' text or a Date (its UTC day, to agree with the timestamp); serial: 1 to 999999, counted by the
   caller (4 digits, more when needed); code: recordCode() of the sealed record, 26 characters (form 2) or 8 (form 1).
   The ID is NOT part of the sealed bytes (it is made from them); it is stored beside the record and its stamp. */
const ID_RE = new RegExp('^TLY-(\\d{4})(\\d\\d)(\\d\\d)-(\\d{4,6})-((?:[' + B32 + ']{5}-){5}[' + B32 + ']{2}|[' + B32 + ']{' + SHORT_CODE_LENGTH + '})$');
export function recordId(date, serial, code) {
  const day = date instanceof Date ? (Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)) : date;
  const m = typeof day === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(day);
  if (!m || new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day) fail('bad-date', 'The record ID needs a real date, as YYYY-MM-DD.');
  if (!Number.isInteger(serial) || serial < 1 || serial > 999999) fail('bad-serial', 'The record ID needs a serial from 1 to 999999.');
  const okCode = n => typeof code === 'string' && code.length === n && [...code].every(ch => B32.includes(ch));
  const head = 'TLY-' + m[1] + m[2] + m[3] + '-' + String(serial).padStart(4, '0') + '-';
  if (okCode(SHORT_CODE_LENGTH)) return head + code;
  if (!okCode(CODE_LENGTH)) fail('bad-code', 'The record ID needs the record code (26 characters, from recordCode).');
  return head + group(code + checkChar(m[1] + m[2] + m[3] + String(serial) + code));
}
/* { date, serial, code, form } or null. A form 2 ID with a wrong check character is null. */
export function parseRecordId(id) {
  const m = typeof id === 'string' && ID_RE.exec(id);
  if (!m) return null;
  const date = m[1] + '-' + m[2] + '-' + m[3], serial = Number(m[4]);
  const raw = m[5].replace(/-/g, ''), form = raw.length === SHORT_CODE_LENGTH ? 1 : 2;
  const code = form === 1 ? raw : raw.slice(0, CODE_LENGTH);
  try { return recordId(date, serial, code) === id ? { date, serial, code, form } : null; } catch { return null; }
}
/* An ID as a person typed or pasted it: any case, spaces or dashes anywhere, Crockford's O for 0 and I or L for 1.
   Returns the ID in its printed form, or null when it is not a well-formed form 2 ID (check character included). */
export function normaliseRecordId(text) {
  if (typeof text !== 'string' || text.length > 200 || /[^\x20-\x7e\t\r\n]/.test(text)) return null;   /* ASCII only: no Unicode case tricks */
  const s = text.toUpperCase().replace(/[\s-]/g, '');
  if (!s.startsWith('TLY')) return null;
  const m = /^(\d{8})(\d{4,6})([0-9A-Z]{27})$/.exec(s.slice(3).replace(/O/g, '0').replace(/[IL]/g, '1'));
  if (!m) return null;
  const id = 'TLY-' + m[1] + '-' + m[2] + '-' + group(m[3]);
  const p = parseRecordId(id);
  return p && p.form === 2 ? id : null;
}
/* The ID of a record, from the record itself (form 2). */
export async function recordIdFor(record, date, serial) {
  return recordId(date, serial, recordCode(await digest('SHA-256', canonicalBytes(record))));
}
/* True only if id is well formed, its code is the code of this record, and, when the record holds a date and a
   serial (every Tally record does), the ID's date and serial are the record's. */
export async function checkRecordId(id, record) {
  const p = parseRecordId(id);
  if (!p) return false;
  if (record && typeof record === 'object' && 'date' in record && p.date !== record.date) return false;
  if (record && typeof record === 'object' && 'serial' in record && p.serial !== record.serial) return false;
  return p.code === recordCode(await digest('SHA-256', canonicalBytes(record)), p.form === 1 ? SHORT_CODE_LENGTH : CODE_LENGTH);
}

/* ---------- parts shared with revocation.mjs (task 7), not for other callers ---------- */
export const internals = Object.freeze({ readNode, kids, val, raw, oidText, parseCert, sigAlgOf, verifyWith, same, generalizedTime, certTime, commonName, X, PROCESSED });
