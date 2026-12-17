// Test only (job stamp-trial): a made-up time service for the trusted time, so no test ever goes on the network.
//  - libWithRoot(root): Tally's seal modules (seal.mjs, revocation.mjs, record.mjs, services.mjs) copied to a scratch
//    folder with every service's certificate replaced by a made-up root, and the same object build.mjs gives the page
//    as window.TallyStamp. The code is the real code; only the trusted certificates are swapped.
//  - swapAnchors(text, root): the same swap on any text that carries services.mjs (the built page, for Chromium).
//  - readRequest(der): what a request carries; reply({ request, auth, time }): a granted reply to it from the
//    made-up authority (seal/test/forge.mjs), with the request's nonce; bridge(handler): a stand-in desktop bridge
//    that records every command the page sends.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as F from '../seal/test/forge.mjs';
import * as S from '../seal/seal.mjs';

const SEAL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'seal');
export const b64 = bytes => Buffer.from(bytes).toString('base64');

/* every stored certificate (four: Sectigo two, DigiCert one, FreeTSA one) becomes the made-up root */
export function swapAnchors(text, rootDer) {
  const der = b64(rootDer), sha = createHash('sha256').update(rootDer).digest('hex');
  let n = 0;
  const out = text.replace(/der: '[A-Za-z0-9+/=]{100,}'/g, () => { n++; return `der: '${der}'`; }).replace(/sha256: '[0-9a-f]{64}'/g, `sha256: '${sha}'`);
  if (n !== 4) throw new Error('expected the four stored certificates of services.mjs, found ' + n);
  return out;
}
export async function libWithRoot(rootDer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-stamp-'));
  for (const f of ['seal.mjs', 'revocation.mjs', 'record.mjs', 'services.mjs']) {
    const t = fs.readFileSync(path.join(SEAL, f), 'utf8');
    fs.writeFileSync(path.join(dir, f), f === 'services.mjs' ? swapAnchors(t, rootDer) : t);
  }
  const at = f => import(pathToFileURL(path.join(dir, f)).href);
  const [seal, record, services] = [await at('seal.mjs'), await at('record.mjs'), await at('services.mjs')];
  return Object.freeze({ SealError: seal.SealError, canonicalText: seal.canonicalText, fingerprint: seal.fingerprint, digest: seal.digest, toHex: seal.toHex, readResponse: seal.readResponse, newInstallationCode: seal.newInstallationCode,
    planRecord: record.planRecord, sealFile: record.sealFile, verifyFile: record.verifyFile, fileText: record.fileText, parseFileText: record.parseFileText, toBase64: record.toBase64, fromBase64: record.fromBase64,
    SERVICES: services.SERVICES, MIN_GAP_MS: services.MIN_GAP_MS, anchorsOf: services.anchorsOf, requestStamp: services.requestStamp });
}

/* a request: { parts (how many), version, alg (OID text), hash, nonce, certReq } */
export function readRequest(der) {
  const { readNode, kids, val, oidText } = S.internals;
  const top = readNode(der, 0, der.length, 0);
  if (top.end !== der.length) throw new Error('extra bytes after the request');
  const k = kids(der, top), mi = kids(der, k[1]), alg = kids(der, mi[0]);
  const nonce = k.slice(2).find(x => x.tag === 0x02), cert = k.slice(2).find(x => x.tag === 0x01);
  return { parts: k.length, version: val(der, k[0])[0], alg: oidText(val(der, alg[0])), hash: val(der, mi[1]).slice(), nonce: nonce ? val(der, nonce).slice() : null, certReq: !!cert };
}

const enc = new TextEncoder(), pad = n => String(n).padStart(2, '0');
const gen = d => F.tlv(0x18, enc.encode(d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'));
/* a granted reply for this request, signed by the made-up authority's signer (ECDSA P-256), at this time */
export async function reply({ request, auth, time }) {
  const q = readRequest(request);
  const tst = F.seq(F.int(1), F.oid('1.2.3.4.1'), F.seq(F.seq(F.oid('2.16.840.1.101.3.4.2.3'), F.tlv(0x05)), F.tlv(0x04, q.hash)), F.int(7), gen(time), ...(q.nonce ? [F.int(q.nonce)] : []));
  const sha256 = async b => new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', b));
  const attrs = [
    F.seq(F.oid('1.2.840.113549.1.9.3'), F.set(F.oid('1.2.840.113549.1.9.16.1.4'))),
    F.seq(F.oid('1.2.840.113549.1.9.4'), F.set(F.tlv(0x04, await sha256(tst)))),
    F.seq(F.oid('1.2.840.113549.1.9.16.2.47'), F.set(F.seq(F.seq(F.seq(F.tlv(0x04, await sha256(auth.signer.der))))))),
  ].sort((a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; });
  const si = F.seq(F.int(1), F.seq(auth.signer.issuerName, auth.signer.serial), F.seq(F.oid('2.16.840.1.101.3.4.2.1')),
    F.tlv(0xa0, ...attrs), F.seq(F.oid('1.2.840.10045.4.3.2')), F.tlv(0x04, await F.sign(auth.signerKeys.privateKey, F.set(...attrs))));
  const sd = F.seq(F.int(3), F.set(F.seq(F.oid('2.16.840.1.101.3.4.2.1'))), F.seq(F.oid('1.2.840.113549.1.9.16.1.4'), F.tlv(0xa0, F.tlv(0x04, tst))),
    F.tlv(0xa0, auth.signer.der, auth.inter.der), F.set(si));
  return F.seq(F.seq(F.int(0)), F.seq(F.oid('1.2.840.113549.1.7.2'), F.tlv(0xa0, sd)));
}
/* the NetReply tsa_request gives the page */
export const netReply = (url, bytes) => ({ url, finalUrl: url, status: 200, size: bytes.length, ms: 5, started: Date.now(), body: b64(bytes) });

/* a stand-in desktop bridge: every command is recorded; handler(cmd, args) answers or throws */
export function bridge(handler) {
  const calls = [];
  return { calls, invoke: async (cmd, args) => { calls.push({ cmd, args }); return handler(cmd, args); } };
}
