/* The seal and the EU trusted list: says whether a timestamp's chain ends in a qualified timestamp service (QTST)
   that was granted on the timestamp's own date, and names the service and its country.
   The chain itself is checked by seal.mjs (readResponse: signature, timestamping purpose, validity at the stated
   time), with the certificates of the qualified services as its only trusted roots; this file then reads the service's
   status history at that time. trustlist.mjs checked the lists themselves. No network call. README, "EU trusted list".
   MIT licence, Copyright (c) 2026 Daniel Brady. */
import { readResponse, certificatesIn, SealError } from './seal.mjs';
import { readCertificate, certificateKey, statusAt, GRANTED, QTST } from './trustlist.mjs';

const MAX_TRIES = 8;   /* anchors tried, one after another, when the first one reached was not granted at the time */
const b64 = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

/* services: the `services` that readTrustLists returned (only lists that passed their checks give services).
   reply: the timestamp service's whole reply (DER), as the seal stores it. expect: { hash, alg, nonce } as for
   readResponse (the hash of the sealed record).
   Returns { qualified, code, service ({ country, tsp, name, status, since }) or null, time, listIssued, stamp, and
   chainCode when not qualified (the seal's refusal code for the last chain tried, or null if none was tried) }.
   qualified is true only when the token passes readResponse with a qualified service's certificate as its trusted
   root, and that service's entry, at the token's stated time, was of type QTST with status granted.
   code: 'qualified'; 'not-on-list' (no chain to any qualified timestamp service); 'not-granted-at-time' (the chain
   reaches one, but it was withdrawn, or not yet granted, at that time); 'not-yet-listed' (the service's entry starts
   after that time). A token that fails its own checks (changed, wrong record, bad signature) throws SealError. */
export async function qualifiedStamp(services, reply, expect) {
  if (!Array.isArray(services)) throw new SealError('bad-input', 'qualifiedStamp needs the services from readTrustLists.');
  /* candidate roots: every certificate a qualified timestamp service is identified by, whose name matches the name or
     the issuer of a certificate the token carries (the check below does the real work; this keeps the list short) */
  const names = new Set();
  for (const c of certificatesIn(reply)) { const r = readCertificate(c.der); names.add(b64(r.subject)); names.add(b64(r.issuer)); }
  /* one root per distinct certificate (a renewed certificate with the same key is kept too: review finding 8); each
     with the services that list a certificate of the same name and key */
  const byDer = new Map(), keyed = [];
  for (const s of services) for (const der of [...s.certs, ...s.history.flatMap(h => h.certs)]) {
    let k, c;
    try { c = readCertificate(der); k = await certificateKey(der); } catch { continue; }
    keyed.push({ s, k });
    if (names.has(b64(c.subject)) && !byDer.has(b64(der))) byDer.set(b64(der), { der, key: k, services: [] });
  }
  for (const r of byDer.values()) for (const { s, k } of keyed) if (k === r.key && !r.services.includes(s)) r.services.push(s);
  const keysOf = async list => { const out = new Set(); for (const der of list) { try { out.add(await certificateKey(der)); } catch { /* unreadable */ } } return out; };
  /* the token's own checks first (record, nonce, signature): a token that fails them throws, whatever the list says */
  const own = await readResponse(reply, { hash: expect.hash, alg: expect.alg, nonce: expect.nonce, roots: false });
  let roots = [...byDer.values()], last = null, stamp = null, chainCode = null;
  for (let n = 0; n < MAX_TRIES && roots.length; n++) {
    /* a chain that does not reach a qualified service (any chain refusal) means: not qualified, never an error */
    try { stamp = await readResponse(reply, { hash: expect.hash, alg: expect.alg, nonce: expect.nonce, roots: roots.map(r => r.der) }); }
    catch (e) { if (e instanceof SealError) { chainCode = e.code; break; } throw e; }
    const hit = roots[stamp.anchorIndex];
    for (const s of hit.services) {
      const at = statusAt(s, stamp.timeMs);
      /* the anchor must be the service's identity in the entry in force then (review finding 2): that entry's own
         certificates, or the current ones when it lists none (one identity per service entry, ETSI TS 119 612) */
      const ident = at && (await keysOf(at.certs && at.certs.length ? at.certs : s.certs)).has(hit.key);
      if (at && ident && at.type === QTST && at.status === GRANTED)
        return { qualified: true, code: 'qualified', service: { country: s.country, tsp: s.tsp, name: s.name, status: at.status, since: at.start }, time: stamp.time, listIssued: s.listIssued, stamp };
      if (!last || last.code !== 'not-granted-at-time')
        last = { code: at ? 'not-granted-at-time' : 'not-yet-listed', service: { country: s.country, tsp: s.tsp, name: s.name, status: at ? at.status : null, since: at ? at.start : null }, listIssued: s.listIssued };
    }
    roots = roots.filter(r => r !== hit);   /* this anchor did not make it qualified: try another path, if any */
  }
  return { qualified: false, code: last ? last.code : 'not-on-list', service: last ? last.service : null, time: own.time, listIssued: last ? last.listIssued : null, chainCode, stamp: null };
}

/* The statement code a screen may show for a stamp, only when qualifiedStamp said qualified: "stamped by a qualified
   service on the EU trusted list on that date" (with the service, its country, the time and the list it was read
   from). Otherwise null, and the seal's own statement (record.mjs, statementFor) is shown unchanged. */
export function qualifiedStatement(result) {
  if (!result || result.qualified !== true || !result.service) return null;
  return { code: 'qualified-eu-trusted-list', values: { service: result.service.name, provider: result.service.tsp, country: result.service.country, time: result.time, listIssued: result.listIssued } };
}
