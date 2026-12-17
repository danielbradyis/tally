/* Makes test/fixtures/revocation/ with OpenSSL (3.0): a made-up authority (root -> intermediate -> timestamp signer),
   a real RFC 3161 token from `openssl ts -reply` for a plan record, and OCSP responses (`openssl ocsp -index`) and
   CRLs (`openssl ca -gencrl`) for each case the revocation tests need. Offline; the private keys are thrown away.
   Run from tally/seal: node tools/make-revocation-fixtures.mjs   (it replaces the folder's contents). Task 7. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { planRecord } from '../record.mjs';
import { newInstallationCode, fingerprint } from '../seal.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'revocation');
const w = mkdtempSync(join(tmpdir(), 'revfx-'));
const p = f => join(w, f);
const ssl = (...a) => execFileSync('openssl', a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const stamp = d => d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
const short = d => stamp(d).slice(2);   /* YYMMDDHHMMSSZ, the index.txt form */

writeFileSync(p('ext.cnf'), `
[root]
basicConstraints = critical, CA:true
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
[inter]
basicConstraints = critical, CA:true, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
[tsa]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, timeStamping
crlDistributionPoints = URI:http://example.invalid/inter.crl
[responder]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = OCSPSigning
noCheck = ignored
[responder-no-nocheck]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = OCSPSigning
[leaf]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = clientAuth
[req]
distinguished_name = dn
[dn]
`);
const key = n => ssl('genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', p(n + '.key'));
const root = (n, cn) => { key(n); ssl('req', '-x509', '-new', '-key', p(n + '.key'), '-subj', '/CN=' + cn, '-days', '3650', '-sha256', '-config', p('ext.cnf'), '-extensions', 'root', '-out', p(n + '.pem')); };
const issue = (n, cn, ca, serial, ext, keyFrom) => {
  if (!keyFrom) key(n);
  ssl('req', '-new', '-key', p((keyFrom || n) + '.key'), '-subj', '/CN=' + cn, '-config', p('ext.cnf'), '-out', p(n + '.csr'));
  ssl('x509', '-req', '-in', p(n + '.csr'), '-CA', p(ca + '.pem'), '-CAkey', p(ca + '.key'), '-set_serial', String(serial), '-days', '1825', '-sha256', '-extfile', p('ext.cnf'), '-extensions', ext, '-out', p(n + '.pem'));
};
root('root', 'Revocation test root (made up)');
issue('inter', 'Revocation test intermediate (made up)', 'root', 0x1001, 'inter');
issue('tsa', 'Revocation test timestamp signer (made up)', 'inter', 0x2001, 'tsa');
issue('responder', 'Revocation test OCSP responder (made up)', 'inter', 0x2002, 'responder');
issue('respnn', 'Revocation test OCSP responder without no-check (made up)', 'inter', 0x2004, 'responder-no-nocheck');
issue('other', 'Revocation test other certificate (made up)', 'inter', 0x2003, 'leaf');
root('rogue', 'Revocation test intermediate (made up)');   /* same name as the intermediate, another key */
issue('rogueresp', 'Revocation test OCSP responder (made up)', 'rogue', 0x2002, 'responder');
root('unrelated', 'Revocation test unrelated authority (made up)');

/* the plan record and its token (OpenSSL's own timestamp service, no nonce) */
const record = planRecord({ program: { version: '0.0-test' }, questionSet: { id: 'revocation-test', version: '1' }, installation: newInstallationCode(),
  date: new Date().toISOString().slice(0, 10), serial: 1, answers: { q1: 'made-up answer' }, derived: { parts: ['test'] } });
const fp = await fingerprint(record);
writeFileSync(p('tsaserial'), '01\n');
writeFileSync(p('ts.cnf'), `[tsa]\ndefault_tsa = t\n[t]\nserial = ${p('tsaserial')}\nsigner_cert = ${p('tsa.pem')}\nsigner_key = ${p('tsa.key')}\ncerts = ${p('inter.pem')}\nsigner_digest = sha256\ndefault_policy = 1.2.3.4.1\ndigests = sha256, sha512\naccuracy = secs:1\ness_cert_id_alg = sha256\n`);
ssl('ts', '-query', '-digest', fp.sha512, '-sha512', '-cert', '-no_nonce', '-out', p('q.tsq'));
ssl('ts', '-reply', '-queryfile', p('q.tsq'), '-config', p('ts.cnf'), '-out', p('token.tsr'));

/* index files: who is revoked, as openssl ca and openssl ocsp read them */
const serialHex = n => ssl('x509', '-in', p(n + '.pem'), '-noout', '-serial').trim().split('=')[1];
const subj = n => ssl('x509', '-in', p(n + '.pem'), '-noout', '-subject', '-nameopt', 'compat').trim().replace(/^subject=/, '');
const end = n => short(new Date(ssl('x509', '-in', p(n + '.pem'), '-noout', '-enddate').trim().split('=')[1]));
const revokedAt = new Date(Date.now() - 3600 * 1000);
const index = (file, rows) => writeFileSync(p(file), rows.map(([n, rev]) => (rev ? 'R' : 'V') + '\t' + end(n) + '\t' + (rev ? short(revokedAt) + ',keyCompromise' : '') + '\t' + serialHex(n) + '\tunknown\t' + subj(n)).join('\n') + (rows.length ? '\n' : ''));
const caConf = (name, ca, idx, extra = '') => {
  writeFileSync(p(name + '.crlnumber'), '01\n');
  writeFileSync(p(name + '.cnf'), `[ca]\ndefault_ca = c\n[c]\ndatabase = ${p(idx)}\ncrlnumber = ${p(name + '.crlnumber')}\ndefault_md = sha256\ndefault_crl_days = 7\nunique_subject = no\n${extra}`);
  return name;
};
const crl = (out, conf, ca, ...more) => { ssl('ca', '-gencrl', '-config', p(conf + '.cnf'), '-cert', p(ca + '.pem'), '-keyfile', p(ca + '.key'), '-out', p(out + '.pem'), ...more); ssl('crl', '-in', p(out + '.pem'), '-outform', 'DER', '-out', p(out + '.der')); };
const ocsp = (out, idx, cert, rsigner, rkey, ...more) => {
  ssl('ocsp', '-issuer', p('inter.pem'), '-cert', p(cert + '.pem'), '-no_nonce', '-reqout', p(out + '.req'));
  ssl('ocsp', '-index', p(idx), '-CA', p('inter.pem'), '-rsigner', p(rsigner + '.pem'), '-rkey', p(rkey + '.key'), '-reqin', p(out + '.req'), '-respout', p(out + '.der'), ...(more.length ? more : ['-ndays', '7']));
};

index('inter-good.txt', [['tsa', false], ['responder', false], ['other', false]]);
index('inter-revoked.txt', [['tsa', true], ['responder', false], ['other', false]]);
index('root-good.txt', [['inter', false]]);
index('root-revoked.txt', [['inter', true]]);
index('empty.txt', []);
caConf('ig', 'inter', 'inter-good.txt'); caConf('ir', 'inter', 'inter-revoked.txt');
caConf('rg', 'root', 'root-good.txt'); caConf('rr', 'root', 'root-revoked.txt');
caConf('rogue', 'rogue', 'empty.txt'); caConf('un', 'unrelated', 'empty.txt');
caConf('ica', 'inter', 'inter-good.txt', 'crl_extensions = x\n[x]\nissuingDistributionPoint = critical, @idp\n[idp]\nonlyCA = TRUE\n');
caConf('idpmatch', 'inter', 'inter-good.txt', 'crl_extensions = x\n[x]\nissuingDistributionPoint = critical, @idp\n[idp]\nfullname = URI:http://example.invalid/other.crl, URI:http://example.invalid/inter.crl\n');
caConf('idpother', 'inter', 'inter-good.txt', 'crl_extensions = x\n[x]\nissuingDistributionPoint = critical, @idp\n[idp]\nfullname = URI:http://example.invalid/other.crl\n');
caConf('ireasons', 'inter', 'inter-good.txt', 'crl_extensions = x\n[x]\nissuingDistributionPoint = critical, @idp\n[idp]\nonlysomereasons = keyCompromise\n');

crl('crl-inter-good', 'ig', 'inter');
crl('crl-inter-revoked', 'ir', 'inter');
crl('crl-root-good', 'rg', 'root');
crl('crl-root-revoked', 'rr', 'root');
crl('crl-inter-wrong-key', 'rogue', 'rogue');                 /* the intermediate's name, another key */
crl('crl-unrelated', 'un', 'unrelated');                      /* another authority: about no certificate in the chain */
crl('crl-inter-only-ca', 'ica', 'inter');                     /* scope: CA certificates only, so not the signer */
crl('crl-inter-some-reasons', 'ireasons', 'inter');           /* a partial CRL: refused */
crl('crl-inter-idp-match', 'idpmatch', 'inter');              /* two distribution points, one of them the signer's */
crl('crl-inter-idp-other', 'idpother', 'inter');              /* a distribution point the signer does not name */
const before = new Date(Date.now() - 2 * 86400 * 1000), wayBefore = new Date(Date.now() - 30 * 86400 * 1000), wayBefore2 = new Date(Date.now() - 23 * 86400 * 1000);
const tsaStart = new Date(ssl('x509', '-in', p('tsa.pem'), '-noout', '-startdate').trim().split('=')[1]);   /* before the token, while the signer existed */
crl('crl-inter-earlier', 'ig', 'inter', '-crl_lastupdate', stamp(tsaStart), '-crl_nextupdate', stamp(new Date(Date.now() + 5 * 86400 * 1000)));   /* in force at the token's time */
crl('crl-inter-old', 'ig', 'inter', '-crl_lastupdate', stamp(wayBefore), '-crl_nextupdate', stamp(wayBefore2));   /* expired before the token */

ocsp('ocsp-tsa-good', 'inter-good.txt', 'tsa', 'responder', 'responder');      /* by a delegated responder */
ocsp('ocsp-tsa-good-direct', 'inter-good.txt', 'tsa', 'inter', 'inter');       /* by the issuer itself */
ocsp('ocsp-tsa-revoked', 'inter-revoked.txt', 'tsa', 'responder', 'responder');
ocsp('ocsp-other-good', 'inter-good.txt', 'other', 'responder', 'responder');  /* about another certificate */
ocsp('ocsp-tsa-wrong-key', 'inter-good.txt', 'tsa', 'rogueresp', 'rogueresp'); /* responder certified by the rogue key */
ocsp('ocsp-tsa-not-responder', 'inter-good.txt', 'tsa', 'other', 'other');     /* signed by a certificate not for OCSP */
ocsp('ocsp-tsa-responder-no-nocheck', 'inter-good.txt', 'tsa', 'respnn', 'respnn');   /* a responder whose own revocation cannot be checked */
ocsp('ocsp-tsa-short', 'inter-good.txt', 'tsa', 'responder', 'responder', '-nmin', '1');

rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const der = n => execFileSync('openssl', ['x509', '-in', p(n + '.pem'), '-outform', 'DER']);
for (const n of ['root', 'inter', 'tsa', 'responder', 'other', 'unrelated']) writeFileSync(join(OUT, n + '.der'), der(n));
writeFileSync(join(OUT, 'token.tsr'), readFileSync(p('token.tsr')));
writeFileSync(join(OUT, 'record.json'), JSON.stringify(record, null, 2) + '\n');
for (const f of ['crl-inter-good', 'crl-inter-revoked', 'crl-root-good', 'crl-root-revoked', 'crl-inter-wrong-key', 'crl-unrelated', 'crl-inter-only-ca', 'crl-inter-some-reasons', 'crl-inter-idp-match', 'crl-inter-idp-other', 'crl-inter-earlier', 'crl-inter-old',
  'ocsp-tsa-good', 'ocsp-tsa-good-direct', 'ocsp-tsa-revoked', 'ocsp-other-good', 'ocsp-tsa-wrong-key', 'ocsp-tsa-not-responder', 'ocsp-tsa-responder-no-nocheck', 'ocsp-tsa-short'])
  writeFileSync(join(OUT, f + '.der'), readFileSync(p(f + '.der')));
writeFileSync(join(OUT, 'MADE.txt'), 'Made by tools/make-revocation-fixtures.mjs with ' + ssl('version').trim() + ' on ' + new Date().toISOString() + '. Made-up authority; private keys not kept.\n');
rmSync(w, { recursive: true, force: true });
console.log('wrote', OUT);
