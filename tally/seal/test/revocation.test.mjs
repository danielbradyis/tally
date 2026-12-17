/* Tests for revocation (seal task 7). Run from tally/seal:  node --test
   Fixtures: test/fixtures/revocation/, made by tools/make-revocation-fixtures.mjs with OpenSSL (a made-up authority:
   root -> intermediate -> timestamp signer; OCSP by `openssl ocsp -index`, CRLs by `openssl ca -gencrl`). The second
   route runs OpenSSL on the same files and must agree on each case (skipped without OpenSSL). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';
import * as V from '../revocation.mjs';

const dirOf = sub => fileURLToPath(new URL('./fixtures/' + sub, import.meta.url));
const rv = name => new Uint8Array(readFileSync(join(dirOf('revocation/'), name)));
const fx = name => new Uint8Array(readFileSync(dirOf(name)));
const refused = code => e => { if (e instanceof S.SealError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || e.message)); };
const item = n => ({ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', der: rv(n + '.der') });
const RECORD = JSON.parse(readFileSync(join(dirOf('revocation/'), 'record.json'), 'utf8'));
const ROOT = rv('root.der');
let TOK;
const tok = async () => (TOK ||= await S.checkStamp(RECORD, rv('token.tsr'), { roots: [ROOT] }));
const check = async (names, t) => { const k = await tok(); return V.checkRevocation(k.chain, names.map(item), t === undefined ? k.timeMs : t); };
const thisUpdateOf = n => n.startsWith('ocsp') ? V.parseOcsp(rv(n + '.der')).responses[0].thisUpdate : V.parseCrl(rv(n + '.der')).thisUpdate;
const nextUpdateOf = n => n.startsWith('ocsp') ? V.parseOcsp(rv(n + '.der')).responses[0].nextUpdate : V.parseCrl(rv(n + '.der')).nextUpdate;
const SIGNER = 'Revocation test timestamp signer (made up)', INTER = 'Revocation test intermediate (made up)';

/* ---------- the module, case by case ---------- */
test('the token chains to the made-up root: signer, intermediate, root', async () => {
  const k = await tok();
  assert.equal(k.chain.length, 3); assert.ok(k.trusted);
});
test('every certificate below the root covered and good: not revoked (OCSP by a responder, OCSP by the issuer, CRLs)', async () => {
  for (const names of [['ocsp-tsa-good', 'crl-root-good'], ['ocsp-tsa-good-direct', 'crl-root-good'], ['crl-inter-good', 'crl-root-good'], ['crl-inter-earlier', 'crl-root-good'], ['ocsp-tsa-good', 'crl-inter-good', 'crl-root-good'], ['crl-inter-idp-match', 'crl-root-good']]) {
    const r = await check(names);
    assert.equal(r.status, 'not-revoked', names.join(' + '));
    assert.deepEqual(r.certificates.map(c => c.status), ['good', 'good', 'trusted-root']);
    assert.deepEqual(r.notCovered, []);
  }
});
test('part of the chain covered: not-covered, naming the certificates without data', async () => {
  const a = await check(['ocsp-tsa-good']);
  assert.equal(a.status, 'not-covered'); assert.deepEqual(a.notCovered, [INTER]);
  const b = await check(['crl-root-good']);
  assert.deepEqual(b.notCovered, [SIGNER]);
  const c = await check([]);
  assert.equal(c.status, 'not-covered'); assert.deepEqual(c.notCovered, [SIGNER, INTER]);
});
test('a revoked certificate is refused, by OCSP or CRL, for the signer or the intermediate, even beside good data', async () => {
  for (const [names, index, kind] of [[['ocsp-tsa-revoked', 'crl-root-good'], 0, 'ocsp'], [['crl-inter-revoked', 'crl-root-good'], 0, 'crl'],
    [['ocsp-tsa-good', 'crl-root-revoked'], 1, 'crl'], [['ocsp-tsa-good', 'crl-inter-revoked', 'crl-root-good'], 0, 'crl'], [['crl-unrelated', 'ocsp-tsa-revoked'], 0, 'ocsp']]) {
    await assert.rejects(check(names), e => {
      refused('certificate-revoked')(e);
      assert.equal(e.details.index, index); assert.equal(e.details.kind, kind); assert.equal(e.details.reason, 'keyCompromise'); assert.match(e.details.time, /^\d{4}-/);
      return true;
    }, names.join(' + '));
  }
});
test('data about another certificate are refused (OCSP for another certificate, CRL of another authority, CRL out of scope)', async () => {
  for (const n of ['ocsp-other-good', 'crl-unrelated', 'crl-inter-only-ca', 'crl-inter-idp-other'])
    await assert.rejects(check([n, 'ocsp-tsa-good', 'crl-root-good']), refused('revocation-other-certificate'), n);
});
test('data signed by the wrong key are refused (rogue responder, a certificate not for OCSP, a CRL by another key of the same name)', async () => {
  for (const n of ['ocsp-tsa-wrong-key', 'ocsp-tsa-not-responder', 'crl-inter-wrong-key', 'ocsp-tsa-responder-no-nocheck'])
    await assert.rejects(check([n, 'crl-root-good']), refused('revocation-wrong-signature'), n);
});
test('stale data are refused: expired before the token, or issued too long after it', async () => {
  await assert.rejects(check(['crl-inter-old', 'crl-root-good']), refused('revocation-stale'));
  const k = await tok();
  /* the short OCSP response (nextUpdate one minute after thisUpdate), checked for a time two minutes after it */
  const tu = thisUpdateOf('ocsp-tsa-short');
  assert.equal(nextUpdateOf('ocsp-tsa-short') - tu, 60000);
  await assert.rejects(check(['ocsp-tsa-short', 'crl-root-good'], tu + 120000), refused('revocation-stale'));
  assert.equal((await check(['ocsp-tsa-short', 'crl-root-good'], tu + 30000)).status, 'not-revoked');
  /* issued after the token: accepted up to 24 hours later, refused beyond */
  const cu = thisUpdateOf('crl-inter-good'), ru = thisUpdateOf('crl-root-good');
  assert.ok(cu >= k.timeMs && cu - k.timeMs < 3600000);
  assert.equal((await check(['crl-inter-good', 'crl-root-good'], Math.max(cu, ru) - V.MAX_AFTER_MS)).status, 'not-revoked');
  await assert.rejects(check(['crl-inter-good', 'crl-root-good'], Math.min(cu, ru) - V.MAX_AFTER_MS - 1000), refused('revocation-stale'));
  /* a CRL in force at the token's time, but checked for a time after its next update */
  await assert.rejects(check(['crl-inter-earlier', 'crl-root-good'], nextUpdateOf('crl-inter-earlier') + 1000), refused('revocation-stale'));
});
test('malformed data are refused, never accepted: cut short, junk, the wrong kind, a refused OCSP answer, a partial CRL', async () => {
  const k = await tok(), run = items => V.checkRevocation(k.chain, items, k.timeMs);
  const good = rv('ocsp-tsa-good.der'), crl = rv('crl-inter-good.der');
  for (const [kind, der] of [['ocsp', good.subarray(0, good.length - 1)], ['crl', crl.subarray(0, 40)], ['ocsp', Uint8Array.of(1, 2, 3)], ['crl', new Uint8Array(0)],
    ['ocsp', crl], ['crl', good], ['ocsp', Uint8Array.of(0x30, 0x03, 0x0a, 0x01, 0x01)], ['crl', rv('crl-inter-some-reasons.der')], ['ocsp', Uint8Array.of(0x30, 0x80, 0, 0)]])
    await assert.rejects(run([{ kind, der }, item('crl-root-good')]), refused('revocation-bad-data'));
  await assert.rejects(run([{ kind: 'ocsp', der: Uint8Array.of(0x30, 0x03, 0x0a, 0x01, 0x06) }]), refused('revocation-bad-data'));
  await assert.rejects(run([{ kind: 'pdf', der: good }]), refused('revocation-bad-input'));
  await assert.rejects(run([{ kind: 'ocsp', der: 'abc' }]), refused('revocation-bad-input'));
  await assert.rejects(V.checkRevocation([k.chain[1], k.chain[0]], [], k.timeMs), refused('revocation-bad-input'));
});
test('review advice 3: an unreadable item beside a revoked one still reports the revocation', async () => {
  const k = await tok();
  await assert.rejects(V.checkRevocation(k.chain, [{ kind: 'crl', der: Uint8Array.of(1) }, item('ocsp-tsa-revoked')], k.timeMs), refused('certificate-revoked'));
});
test('one changed byte: in the signature (wrong signature), in the signed part (wrong signature or unreadable), never accepted', async () => {
  const k = await tok();
  for (const n of ['ocsp-tsa-good', 'crl-inter-good', 'ocsp-tsa-revoked', 'crl-inter-revoked']) {
    const der = rv(n + '.der');
    let accepted = 0;
    for (let i = 0; i < der.length; i += 7) {
      const bad = der.slice(); bad[i] ^= 0x01;
      try { const r = await V.checkRevocation(k.chain, [{ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', der: bad }, item('crl-root-good')], k.timeMs); if (r.status === 'not-revoked') accepted++; }
      catch (e) { if (!(e instanceof S.SealError)) throw e; }
    }
    assert.equal(accepted, 0, n);
  }
});
test('the signer as its own root: nothing to cover', async () => {
  const k = await tok();
  const r = await V.checkRevocation([k.chain[0]], [], k.timeMs);
  assert.equal(r.status, 'only-trusted-root');
});

/* ---------- the sealed file ---------- */
const sealWith = (revocation, roots = [ROOT]) => R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots, revocation: revocation && revocation.map(item) });
test('sealed file with full revocation data: verified, "not revoked, by data stored with the seal", revocation off notChecked', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  assert.equal(f.stamp.revocation.length, 2); assert.deepEqual(f.stamp.revocation.map(x => x.kind), ['ocsp', 'crl']);
  assert.ok(f.statement.some(s => s.code === 'revocation-data-stored' && s.values.items === 2));
  const v = await R.verifyFile(R.fileText(f), { roots: [ROOT] });
  assert.equal(v.ok, true); assert.equal(v.level, 'verified'); assert.equal(v.checks.revocation, 'not-revoked');
  assert.ok(v.messages.some(m => m.code === 'not-revoked-by-stored-data' && m.values.certificates === 2));
  assert.ok(!v.notChecked.includes('revocation'));
});
test('sealed file with part of the chain covered: kept; verifyFile names the certificate not covered', async () => {
  const f = await sealWith(['ocsp-tsa-good']);
  const v = await R.verifyFile(f, { roots: [ROOT] });
  assert.equal(v.ok, true); assert.equal(v.checks.revocation, 'not-covered');
  assert.deepEqual(v.messages.find(m => m.code === 'revocation-not-covered').values, { certificates: [INTER] });
  assert.ok(v.notChecked.includes('revocation')); assert.ok(!v.messages.some(m => m.code === 'not-revoked-by-stored-data'));
});
test('a file without revocation data verifies exactly as before and says revocation was not checked', async () => {
  const f = await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT] });
  assert.deepEqual(Object.keys(f.stamp).sort(), ['alg', 'root', 'rootSha256', 'time', 'token']);
  assert.ok(!f.statement.some(s => s.code === 'revocation-data-stored'));
  const v = await R.verifyFile(f, { roots: [ROOT] });
  assert.equal(v.ok, true); assert.equal(v.level, 'verified'); assert.equal(v.checks.revocation, 'not-checked');
  assert.deepEqual(v.messages.find(m => m.code === 'revocation-not-checked').values, { reason: 'no-data' });
  assert.ok(v.notChecked.includes('revocation'));
  /* an empty list is the same as none */
  assert.deepEqual(await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT], revocation: [] }), f);
});
test('sealFile refuses revoked, wrongly signed, unrelated, stale or malformed data, and data without roots', async () => {
  await assert.rejects(sealWith(['ocsp-tsa-revoked', 'crl-root-good']), refused('certificate-revoked'));
  await assert.rejects(sealWith(['ocsp-tsa-good', 'crl-root-revoked']), refused('certificate-revoked'));
  await assert.rejects(sealWith(['ocsp-tsa-wrong-key']), refused('revocation-wrong-signature'));
  await assert.rejects(sealWith(['ocsp-other-good']), refused('revocation-other-certificate'));
  await assert.rejects(sealWith(['crl-inter-old']), refused('revocation-stale'));
  await assert.rejects(R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT], revocation: [{ kind: 'crl', der: Uint8Array.of(5) }] }), refused('revocation-bad-data'));
  await assert.rejects(sealWith(['ocsp-tsa-good'], false), refused('revocation-needs-roots'));
  await assert.rejects(R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT], revocation: 'x' }), refused('bad-stamp'));
});
test('a file whose revocation data were swapped afterwards fails: revoked, unrelated or stale data are never reported as not revoked', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const swap = async (names, want, reason) => {
    const g = JSON.parse(JSON.stringify(f));
    g.stamp.revocation = names.map(n => ({ kind: item(n).kind, data: R.toBase64(rv(n + '.der')) }));
    g.statement = R.statementFor(g.record, g.stamp);
    const v = await R.verifyFile(g, { roots: [ROOT] });
    assert.equal(v.ok, false, names.join(' + ')); assert.equal(v.checks.revocation, want);
    assert.ok(!v.messages.some(m => m.code === 'not-revoked-by-stored-data'));
    if (reason) assert.equal(v.messages.find(m => m.code === 'revocation-data-invalid').values.reason, reason);
    return v;
  };
  const r = await swap(['ocsp-tsa-revoked', 'crl-root-good'], 'revoked');
  assert.equal(r.messages.find(m => m.code === 'certificate-revoked').values.name, SIGNER);
  await swap(['crl-inter-good', 'crl-root-revoked'], 'revoked');
  await swap(['ocsp-other-good', 'crl-root-good'], 'invalid', 'revocation-other-certificate');
  await swap(['ocsp-tsa-wrong-key', 'crl-root-good'], 'invalid', 'revocation-wrong-signature');
  await swap(['crl-inter-old', 'crl-root-good'], 'invalid', 'revocation-stale');
  /* a statement that does not match the stored count fails as before */
  const h = JSON.parse(JSON.stringify(f)); h.stamp.revocation.pop();
  assert.equal((await R.verifyFile(h, { roots: [ROOT] })).checks.statement, 'differs');
});
test('revocation data are checked only on a chain to the caller\'s own root; malformed fields make the file unreadable', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const v = await R.verifyFile(f);
  assert.equal(v.level, 'stamped'); assert.equal(v.checks.revocation, 'not-checked');
  assert.deepEqual(v.messages.find(m => m.code === 'revocation-not-checked').values, { reason: 'chain-not-verified' });
  for (const change of [s => { s.root = null; s.rootSha256 = null; }, s => { s.revocation = []; }, s => { s.revocation[0].kind = 'pdf'; }, s => { s.revocation[0].data = '%%'; }, s => { s.revocation[0].extra = 1; }, s => { s.revocation = 'x'; }]) {
    const g = JSON.parse(JSON.stringify(f)); change(g.stamp);
    assert.equal((await R.verifyFile(g, { roots: [ROOT] })).level, 'unreadable');
  }
});

/* ---------- second route: OpenSSL on the same files ---------- */
let openssl = false; try { execFileSync('openssl', ['version'], { stdio: 'pipe' }); openssl = true; } catch { /* skipped */ }
/* What `openssl ocsp -respin` says, made independent of the machine's clock (fault of 18 November 2026). -attime sets
   the time OpenSSL checks the responder's chain at, but OpenSSL always checks the response's own dates against the
   clock (OCSP_check_validity), so its "Status times invalid" warning is set aside and the dates it prints are checked
   here against the time Tally uses, by revocation.mjs's rule. Same result today and in a year. */
const ocspSaysAt = (args, at) => {
  const run = spawnSync('openssl', ['ocsp', ...args, '-attime', String(Math.floor(at / 1000))]);
  const out = String(run.stdout) + String(run.stderr);
  const status = (/: (?:WARNING: Status times invalid\.\n(?:.*:error:.*\n)*)?(good|revoked|unknown)\n/.exec(out) || [])[1] || null;
  const date = label => { const m = new RegExp('\\t' + label + ': (.+)\\n').exec(out); return m ? Date.parse(m[1]) : NaN; };
  const tu = date('This Update'), nu = date('Next Update');
  const inForce = tu <= at ? at <= nu : tu - at <= V.MAX_AFTER_MS;
  return { out, verified: /Response verify OK/.test(out), status, inForce };
};
test('OpenSSL agrees on each OCSP case (openssl ocsp -respin: signature, responder, status) (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-'));
  try {
    const pem = n => { const p = join(dir, n + '.pem'); if (!existsSync(p)) execFileSync('openssl', ['x509', '-inform', 'DER', '-in', join(dirOf('revocation/'), n + '.der'), '-out', p]); return p; };
    const k = await tok();
    const why = { 'ocsp-tsa-good': 'good', 'ocsp-tsa-good-direct': 'good', 'ocsp-tsa-short': 'good', 'ocsp-tsa-revoked': 'revoked', 'ocsp-other-good': /No Status found/,
      'ocsp-tsa-wrong-key': /certificate verify error/, 'ocsp-tsa-not-responder': /missing ocspsigning usage/ };
    for (const n of Object.keys(why)) {
      const at = n === 'ocsp-tsa-short' ? thisUpdateOf(n) : k.timeMs;
      const o = ocspSaysAt(['-respin', join(dirOf('revocation/'), n + '.der'), '-issuer', pem('inter'), '-cert', pem('tsa'), '-CAfile', pem('root'), '-verify_other', pem('inter')], at), out = o.out;
      const opensslGood = o.verified && o.status === 'good' && o.inForce;
      let mine;
      try { const r = await V.checkRevocation(k.chain, [item(n)], at); mine = r.certificates[0].status === 'good'; }
      catch (e) { if (!(e instanceof S.SealError)) throw e; mine = false; }
      assert.equal(mine, opensslGood, n + ': OpenSSL said ' + out.replace(/\s+/g, ' ').slice(0, 200));
      if (typeof why[n] === 'string') { assert.ok(o.verified && o.inForce, n); assert.equal(o.status, why[n], n); } else assert.match(out, why[n], n);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('OpenSSL agrees on each CRL case (openssl verify -crl_check at a stated time: signature, scope, listing, dates) (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-'));
  try {
    const pem = n => { const p = join(dir, n + '.pem'); if (!existsSync(p)) execFileSync('openssl', ['x509', '-inform', 'DER', '-in', join(dirOf('revocation/'), n + '.der'), '-out', p]); return p; };
    const crlPem = n => { const p = join(dir, n + '.crl.pem'); execFileSync('openssl', ['crl', '-inform', 'DER', '-in', join(dirOf('revocation/'), n + '.der'), '-out', p]); return p; };
    const k = await tok();
    /* OpenSSL wants a CRL in force at the time it checks: for a CRL issued just after the token (accepted here up to
       24 hours later, README), both are asked about the CRL's own date; otherwise about the token's time. */
    const cases = [['crl-inter-good', 'tsa', 0, /: OK/], ['crl-inter-earlier', 'tsa', 0, /: OK/], ['crl-inter-revoked', 'tsa', 0, /certificate revoked/], ['crl-inter-wrong-key', 'tsa', 0, /CRL signature failure/],
      ['crl-unrelated', 'tsa', 0, /unable to get certificate CRL/], ['crl-inter-only-ca', 'tsa', 0, /different CRL scope/], ['crl-inter-some-reasons', 'tsa', 0, /unable to get certificate CRL/], ['crl-inter-idp-match', 'tsa', 0, /: OK/], ['crl-inter-idp-other', 'tsa', 0, /different CRL scope/],
      ['crl-inter-old', 'tsa', 0, /CRL has expired/], ['crl-root-good', 'inter', 1, /: OK/], ['crl-root-revoked', 'inter', 1, /certificate revoked/]];
    for (const [n, who, index, why] of cases) {
      let at = k.timeMs;
      try { const tu = thisUpdateOf(n); if (tu > at && tu - at <= V.MAX_AFTER_MS) at = tu; } catch { /* unreadable here: OpenSSL is asked at the token's time */ }
      const args = ['verify', '-crl_check', '-CAfile', pem('root'), ...(who === 'tsa' ? ['-untrusted', pem('inter')] : []), '-CRLfile', crlPem(n), '-attime', String(Math.floor(at / 1000)), pem(who)];
      let out = '', ok;
      try { out = execFileSync('openssl', args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); ok = /: OK/.test(out); }
      catch (e) { out = String(e.stdout) + String(e.stderr); ok = false; }
      let mine;
      try { const r = await V.checkRevocation(k.chain, [item(n)], at); mine = r.certificates[index].status === 'good'; }
      catch (e) { if (!(e instanceof S.SealError)) throw e; mine = false; }
      assert.equal(mine, ok, n + ': OpenSSL said ' + out.replace(/\s+/g, ' ').slice(0, 200));
      assert.match(out, why, n);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- real data: Sectigo and DigiCert, fetched once on 18 November 2026 at 21:09 UTC (README, "Revocation") ---------- */
const real = n => new Uint8Array(readFileSync(join(dirOf('real-revocation/'), n)));
const plan = () => JSON.parse(readFileSync(dirOf('sample-plan.json'), 'utf8'));
const fromToken = (file, cn) => S.certificatesIn(fx(file)).find(x => x.subject === cn).der;
const realChain = async (file, nonce, root) => (await S.checkStamp(plan(), fx(file), { nonce: S.fromHex(nonce), roots: [root] }));
test('real Sectigo token (anchored at CA R35): its OCSP response and R35\'s CRL each show the signer not revoked', async () => {
  const k = await realChain('sectigo.tsr', '619e4f24e9559e53', fromToken('sectigo.tsr', 'Sectigo Qualified Time Stamping CA R35'));
  assert.equal(k.chain.length, 2);
  for (const items of [[{ kind: 'ocsp', der: real('sectigo-signer.ocsp') }], [{ kind: 'crl', der: real('sectigo-r35.crl') }]]) {
    const r = await V.checkRevocation(k.chain, items, k.timeMs);
    assert.equal(r.status, 'not-revoked'); assert.match(r.certificates[0].name, /Sectigo Qualified Time Stamping Signer #3/);
  }
  /* DigiCert's data say nothing about Sectigo's chain */
  await assert.rejects(V.checkRevocation(k.chain, [{ kind: 'ocsp', der: real('digicert-signer.ocsp') }], k.timeMs), refused('revocation-other-certificate'));
  await assert.rejects(V.checkRevocation(k.chain, [{ kind: 'crl', der: real('digicert-ca1.crl') }], k.timeMs), refused('revocation-other-certificate'));
});
test('real DigiCert token (anchored at Trusted Root G4): OCSP for both certificates, or both CRLs, cover the chain; one alone does not', async () => {
  const k = await realChain('digicert.tsr', '3798a8ed528389c8', fromToken('digicert.tsr', 'DigiCert Trusted Root G4'));
  assert.equal(k.chain.length, 3);
  const ocsp = n => ({ kind: 'ocsp', der: real(n) }), crl = n => ({ kind: 'crl', der: real(n) });
  for (const items of [[ocsp('digicert-signer.ocsp'), ocsp('digicert-ca1.ocsp')], [crl('digicert-ca1.crl'), crl('digicert-g4.crl')], [ocsp('digicert-signer.ocsp'), crl('digicert-g4.crl')]])
    assert.equal((await V.checkRevocation(k.chain, items, k.timeMs)).status, 'not-revoked');
  const part = await V.checkRevocation(k.chain, [ocsp('digicert-signer.ocsp')], k.timeMs);
  assert.equal(part.status, 'not-covered'); assert.deepEqual(part.notCovered, ['DigiCert Trusted G4 TimeStamping RSA4096 SHA256 2025 CA1']);
  /* one changed byte in a real signature is refused */
  const bad = real('digicert-ca1.crl'); bad[bad.length - 5] ^= 1;
  await assert.rejects(V.checkRevocation(k.chain, [ocsp('digicert-signer.ocsp'), { kind: 'crl', der: bad }], k.timeMs), refused('revocation-wrong-signature'));
});
test('real data: OpenSSL agrees (openssl ocsp -respin and openssl crl -verify, against the same issuers) (skipped without OpenSSL)', { skip: !openssl }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-'));
  try {
    const save = (n, der) => { const p = join(dir, n); writeFileSync(p, '-----BEGIN CERTIFICATE-----\n' + Buffer.from(der).toString('base64').replace(/.{64}/g, '$&\n') + '\n-----END CERTIFICATE-----\n'); return p; };
    const certs = f => S.certificatesIn(fx(f));
    const sc = certs('sectigo.tsr'), dc = certs('digicert.tsr');
    const by = (list, cn) => list.find(c => c.subject === cn).der;
    const sSigner = save('ss.pem', by(sc, 'Sectigo Qualified Time Stamping Signer #3')), sR35 = save('sr35.pem', by(sc, 'Sectigo Qualified Time Stamping CA R35'));
    const dSigner = save('ds.pem', by(dc, 'DigiCert SHA512 RSA4096 Timestamp Responder 2026 1')), dCa1 = save('dca1.pem', by(dc, 'DigiCert Trusted G4 TimeStamping RSA4096 SHA256 2025 CA1')), dG4 = save('dg4.pem', by(dc, 'DigiCert Trusted Root G4'));
    const sT = (await realChain('sectigo.tsr', '619e4f24e9559e53', fromToken('sectigo.tsr', 'Sectigo Qualified Time Stamping CA R35'))).timeMs;
    const dT = (await realChain('digicert.tsr', '3798a8ed528389c8', fromToken('digicert.tsr', 'DigiCert Trusted Root G4'))).timeMs;
    for (const [resp, issuer, cert, at] of [['sectigo-signer.ocsp', sR35, sSigner, sT], ['digicert-signer.ocsp', dCa1, dSigner, dT], ['digicert-ca1.ocsp', dG4, dCa1, dT]]) {
      const o = ocspSaysAt(['-respin', join(dirOf('real-revocation/'), resp), '-issuer', issuer, '-cert', cert, '-CAfile', issuer, '-partial_chain'], at);
      assert.ok(o.verified, resp + ': ' + o.out.slice(0, 200)); assert.equal(o.status, 'good', resp); assert.ok(o.inForce, resp + ': not in force at the token\'s time');
    }
    for (const [crlFile, issuer] of [['sectigo-r35.crl', sR35], ['digicert-ca1.crl', dCa1], ['digicert-g4.crl', dG4]]) {
      const r = spawnSync('openssl', ['crl', '-inform', 'DER', '-in', join(dirOf('real-revocation/'), crlFile), '-CAfile', issuer, '-noout']);
      assert.match(String(r.stdout) + String(r.stderr), /verify OK/, crlFile);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
