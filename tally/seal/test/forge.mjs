/* Test-only: makes certificates and RFC 3161 replies with throwaway keys made by WebCrypto at test time, so the chain
   check can be tried against made-up authorities (expired, wrong purpose, not a CA, broken link, weak keys).
   Nothing here is a real authority, and no private key is stored. Written from RFC 5280, RFC 5652 and RFC 3161.
   MIT licence, Copyright (c) 2026 Daniel Brady. */
const subtle = globalThis.crypto.subtle;
const cat = parts => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const len = n => { if (n < 0x80) return [n]; const b = []; while (n > 0) { b.unshift(n & 0xff); n = Math.floor(n / 256); } return [0x80 | b.length, ...b]; };
export const tlv = (tag, ...parts) => { const body = cat(parts); return cat([Uint8Array.from([tag, ...len(body.length)]), body]); };
export const seq = (...p) => tlv(0x30, ...p), set = (...p) => tlv(0x31, ...p);
export function oid(dotted) {
  const p = dotted.split('.').map(Number), out = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) { const b = [n & 0x7f]; for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) b.unshift(0x80 | (v & 0x7f)); out.push(...b); }
  return tlv(0x06, Uint8Array.from(out));
}
export function int(v) {   /* a number, or the bytes of a positive number */
  let b = typeof v === 'number' ? (() => { const a = []; do { a.unshift(v & 0xff); v = Math.floor(v / 256); } while (v > 0); return Uint8Array.from(a); })() : v;
  let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.subarray(i);
  return tlv(0x02, b[0] & 0x80 ? cat([Uint8Array.of(0), b]) : b);
}
const text = s => new TextEncoder().encode(s);
export const name = cn => seq(set(seq(oid('2.5.4.3'), tlv(0x0c, text(cn)))));
const pad = n => String(n).padStart(2, '0');
const utc = d => tlv(0x17, text(pad(d.getUTCFullYear() % 100) + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'));
const gen = d => tlv(0x18, text(d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'));
const certTime = d => d.getUTCFullYear() < 2050 ? utc(d) : gen(d);

/* keys: { kind: 'ECDSA' | 'RSA', bits, exponent } */
export async function newKey(o = {}) {
  if (o.kind === 'RSA')
    return subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: o.bits || 2048, publicExponent: o.exponent || Uint8Array.of(1, 0, 1), hash: 'SHA-256' }, true, ['sign', 'verify']);
  return subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
}
const isRsa = key => key.algorithm.name === 'RSASSA-PKCS1-v1_5';
const sigAlg = key => isRsa(key) ? seq(oid('1.2.840.113549.1.1.11'), tlv(0x05)) : seq(oid('1.2.840.10045.4.3.2'));
export const spkiOf = async keys => new Uint8Array(await subtle.exportKey('spki', keys.publicKey));
/* a DER signature; for ECDSA, opts.padR writes r with a needless leading zero (not minimal DER) */
export async function sign(priv, data, opts = {}) {
  if (isRsa(priv)) return new Uint8Array(await subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, priv, data));
  const raw = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, data));
  const r = int(raw.subarray(0, 32)), s = int(raw.subarray(32));
  const rr = opts.padR ? tlv(0x02, cat([Uint8Array.of(0), r.subarray(2)])) : r;
  return seq(rr, s);
}

/* extensions */
const ext = (id, critical, value) => critical ? seq(oid(id), tlv(0x01, Uint8Array.of(0xff)), tlv(0x04, value)) : seq(oid(id), tlv(0x04, value));
export const bc = (ca, pathLen = null, critical = true) => ext('2.5.29.19', critical, seq(...(ca ? [tlv(0x01, Uint8Array.of(0xff))] : []), ...(pathLen === null ? [] : [int(pathLen)])));
export const ku = (byte, critical = true) => { let u = 0; while (u < 7 && !((byte >> u) & 1)) u++; return ext('2.5.29.15', critical, tlv(0x03, Uint8Array.of(u, byte))); };
export const eku = (ids, critical = true) => ext('2.5.29.37', critical, seq(...ids.map(oid)));
export const rawExt = (id, critical, value) => ext(id, critical, value);
export const TIMESTAMPING = '1.3.6.1.5.5.7.3.8';
export const KU_SIGN = 0x80, KU_CERT_SIGN = 0x04, KU_CRL_SIGN = 0x02;

/* a certificate: { subject, issuer (common names), serial, notBefore, notAfter (Dates), keys (the subject's), signer
   (the issuer's private key), exts (list), padR } -> { der, subjectName, issuerName, serial } */
export async function cert(o) {
  const tbs = seq(tlv(0xa0, int(2)), int(o.serial || 1), sigAlg(o.signer), name(o.issuer),
    seq(certTime(o.notBefore || new Date(Date.UTC(2020, 0, 1))), certTime(o.notAfter || new Date(Date.UTC(2120, 0, 1)))),
    name(o.subject), await spkiOf(o.keys), ...(o.exts && o.exts.length ? [tlv(0xa3, seq(...o.exts))] : []));
  const der = seq(tbs, sigAlg(o.signer), tlv(0x03, cat([Uint8Array.of(0), await sign(o.signer, tbs, { padR: o.padR })])));
  return { der, issuerName: name(o.issuer), serial: int(o.serial || 1) };
}

/* a granted RFC 3161 reply for a SHA-512 hash: { hash, signerCert (from cert()), signerKeys, certs (DER list to carry),
   time (Date), padR } */
export async function token(o) {
  const tst = seq(int(1), oid('1.2.3.4.1'), seq(seq(oid('2.16.840.1.101.3.4.2.3'), tlv(0x05)), tlv(0x04, o.hash)), int(7), gen(o.time));
  const sha256 = async b => new Uint8Array(await subtle.digest('SHA-256', b));
  const attrs = [
    seq(oid('1.2.840.113549.1.9.3'), set(oid('1.2.840.113549.1.9.16.1.4'))),
    seq(oid('1.2.840.113549.1.9.4'), set(tlv(0x04, await sha256(tst)))),
    seq(oid('1.2.840.113549.1.9.16.2.47'), set(seq(seq(seq(tlv(0x04, await sha256(o.signerCert.der))))))),
  ].sort((a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; });
  const signedSet = set(...attrs), priv = o.signerKeys.privateKey;
  const si = seq(int(1), seq(o.signerCert.issuerName, o.signerCert.serial), seq(oid('2.16.840.1.101.3.4.2.1')),
    tlv(0xa0, ...attrs), sigAlg(priv), tlv(0x04, await sign(priv, signedSet, { padR: o.padR })));
  const sd = seq(int(3), set(seq(oid('2.16.840.1.101.3.4.2.1'))), seq(oid('1.2.840.113549.1.9.16.1.4'), tlv(0xa0, tlv(0x04, tst))),
    tlv(0xa0, ...o.certs), set(si));
  return seq(seq(int(0)), seq(oid('1.2.840.113549.1.7.2'), tlv(0xa0, sd)));
}

/* A standard three-level made-up authority: root -> intermediate -> signer, all ECDSA P-256 unless overridden.
   o: { root, inter, signer } each a partial cert() option set (exts, notBefore, notAfter, keys...), plus time. */
export async function authority(o = {}) {
  const rootKeys = o.rootKeys || await newKey(), interKeys = o.interKeys || await newKey(), signerKeys = o.signerKeys || await newKey();
  const root = await cert({ subject: 'Test root (made up)', issuer: 'Test root (made up)', keys: rootKeys, signer: rootKeys.privateKey,
    exts: [bc(true), ku(KU_CERT_SIGN | KU_CRL_SIGN)], ...(o.root || {}) });
  const inter = await cert({ subject: 'Test intermediate (made up)', issuer: 'Test root (made up)', serial: 2, keys: interKeys, signer: rootKeys.privateKey,
    exts: [bc(true, 0), ku(KU_CERT_SIGN | KU_CRL_SIGN)], ...(o.inter || {}) });
  const signer = await cert({ subject: 'Test signer (made up)', issuer: 'Test intermediate (made up)', serial: 3, keys: signerKeys, signer: interKeys.privateKey,
    exts: [bc(false), ku(KU_SIGN), eku([TIMESTAMPING])], ...(o.signer || {}) });
  return { root, inter, signer, rootKeys, interKeys, signerKeys };
}
