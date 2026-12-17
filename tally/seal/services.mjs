/* Tally seal: the timestamp services of version 1, in the order they are tried, with the certificate that verifies
   each one's replies kept here as data (Daniel, 28 November 2026: "the stamp must ship"; research
   tally/docs/research/2026-11-28-stamp-v1/REPORT.md, "Recommendation for version 1", point 2).
   Order: Sectigo qualified, DigiCert, FreeTSA. BOSA is not on the list (its terms say non-commercial use only).
   requestStamp asks them in turn: it goes on to the next service only when one cannot be reached or refuses; a
   reply that does not pass readResponse is an error to show, and is never retried somewhere else.
   This file makes no network call: the caller gives `send` (in the desktop app, the Rust command tsa_request of
   tally/src-tauri/src/seal_net.rs, whose allow-list holds exactly the three addresses below).
   Plain JavaScript, no dependency beyond seal.mjs. MIT licence, Copyright (c) 2026 Daniel Brady. */
import { SealError, buildRequest, readResponse, digest, toHex } from './seal.mjs';

const fail = (code, message) => { throw new SealError(code, message); };

/* Sectigo asks for 15 seconds or more between stamps made by a script (TERMS.md, source S1). Tally keeps the same
   pace with every service. */
export const MIN_GAP_MS = 15000;

/* Each anchor: the certificate (DER, base64), its SHA-256, where it came from and when. All three were downloaded on
   28 November 2026 and each was also found, byte for byte or by key, in a real reply of its service (test/services.test.mjs).
   - Sectigo: the certificate of the qualified service itself ("Sectigo Qualified Time Stamping CA R35"), the one the
     Spanish trusted list names (test/fixtures/trust-lists/ES-2026-11-04.xml holds the same bytes), and the self-signed
     root above it (R45), from the address R35 itself names as its issuer's, so a reply still chains if Sectigo
     replaces R35. R45 came over plain http and no second source confirmed it; it adds nothing an attacker could
     use without Sectigo's own root key.
   - DigiCert: the self-signed root. DigiCert's replies carry a copy of it cross-signed by an older root; the chain
     check matches by name and key.
   - FreeTSA: its own root, a private one (no public authority vouches for it). freetsa.org prints the SHA-256 of the
     PEM file it serves (2151b61137ffa86bf664691ba67e7da0b19f98c758e3d228d5d8ebf27e044438), which matched. */
export const SERVICES = Object.freeze([
  { id: 'sectigo', name: 'Sectigo', url: 'https://timestamp.sectigo.com/qualified', qualified: true, encrypted: true,
    anchors: [{ name: 'Sectigo Qualified Time Stamping CA R35', sha256: 'cd0a3e00a1bdae3a159fa9e3d70f8e664f560fdce16357cbe440ed0b0d88244f',
      source: 'http://crt.sectigo.com/SectigoQualifiedTimeStampingCAR35.crt', fetched: '2026-11-28', notAfter: '2035-10-04',
      der: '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' },
      { name: 'Sectigo Qualified Time Stamping Root R45', sha256: 'f871f8976b4068d700d5f281084b4a29eaf4b8f35743330ba062fab46f58c2ed',
      source: 'http://crt.sectigo.com/SectigoQualifiedTimeStampingRootR45.crt', fetched: '2026-11-28', notAfter: '2045-10-04',
      der: 'MIIFiDCCA3CgAwIBAgIQeyTgGTPHlt/EBM4BFh9TczANBgkqhkiG9w0BAQwFADBeMQswCQYDVQQGEwJFUzEcMBoGA1UEChMTU2VjdGlnbyAoRXVyb3BlKSBTTDExMC8GA1UEAxMoU2VjdGlnbyBRdWFsaWZpZWQgVGltZSBTdGFtcGluZyBSb290IFI0NTAeFw0yMDEwMDUwMDAwMDBaFw00NTEwMDQyMzU5NTlaMF4xCzAJBgNVBAYTAkVTMRwwGgYDVQQKExNTZWN0aWdvIChFdXJvcGUpIFNMMTEwLwYDVQQDEyhTZWN0aWdvIFF1YWxpZmllZCBUaW1lIFN0YW1waW5nIFJvb3QgUjQ1MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAmxd6gVF16BNKraRrsc8dxZddzMAXlGxX8jMin2aivnwcsTL/bTZqgvXqxz98m8XaeSYJn3WOnebxiw7qdfDSFGR/Gm+i+/ExnnW2zEdYZNBPU9jl8Tq6e1y6fjOrNMfM8tDlgHG7AnLEcP9cIrk1eC6O2CmMzu/YMMwhzIFVdGx0/heH/cq9+GtV++L0oEE57277c2IjU9hArl3o4L3YsUmBwPXF+uILNRMsCMacB1kh0zMn8+wH7WKh8tL/78IhqTglWoIHPOEuGS74/r+5ixCjhsaBJmftiKjIkEC+mbdxOMwK6bB7PcGtsMY1IZxBr0bbJhX0OL675VCc3sH0CDMEaxWK82xg626ulHkO1i6u1js1dpHRBzSPwm8IbbI5HMHpxe9zLmTRTjMasOaa4jAXQIYdmTcTRCGGanTiS3JRWDz48mLhfAhLi2ktH7FF8ZnRazJJJrJaEZgq32Fn3uBYV6FzwYrBdwBgQfhMJmlC9uRH6O9IZarm4j2ntgobjKNCfuzu1D7nbYT5NSr79P2CKNkgdGErDOf5d+hnatg/5Ga/3Bj0Ft6wRNmcM1Soof+/Baum1iCAw1Yq2Nt8wDEn2gs3SZOSpgBTQyXvaNIkdnSo/aEkn52a3vdjJtqJkVcweWn+2ZXAfQsCA9VAeIbDC5beYlrdTAaVg0pHVwECAwEAAaNCMEAwHQYDVR0OBBYEFFmBqMOFZOfjRKRpUiaUU/Y7De7eMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBDAUAA4ICAQAQ5fIzOSb7rPwmDEVfsfqAeNeGDOJYnJBZ2/LwAskopaGtwaT26JbIKEVZNrmX/AhGuMRa9FhflWPyzqd+XTKaaNTHMO3SrqUGco89x8bF7gIfNtQOkahq9VFhb1Hde6Cg3AqA/BcjT9Nzpxf0tlDoU/v8x2qLHFcri+bOpHOwZoVqybhHv64qrcKy1uU52Wwu4x7efGivn6lAdKdgTh9UD4Pwbmno16DtDWpIAAr/UgujWAymZPPvU337tkGjcGdkMmw8fFsU+gyoArSMT68vNZVRyDdA1AYKpAHAjPm/UtMXmKisnqqZGFwIetffgtRuEO8ic06Kaz5avA1eaSdg2o8bdVWV8nbaytKpUccWxismeIIZD9yYRq/6Wr+sn/VfKhfnQoEQnlQvzddjePWT8XSKLDARz5FJ5zUkLsEB/6bCweHfI3vlLKRBO2yOOCq/Fp92ww97BERoDaPJpuONrAmef+irVDOwQ4K6jTUe+tiigKtktRYjnrKbsk0wA9e2zokx8ECjx+NPGIXRYCViJ2ZXfb/RMwmXpWW9HsqkkE4QYu4WkuLFnNyUxazfKzoh1tBM6nmQgDofehzXIYIKE57APNIH8khQFUiieadK8N1x6SDuR5K0jRf9Mu/ExJsHzqLvXGgomeMlPvjoNbzzx8+7rIlPbXGmg1td75VgUg==' }] },
  /* DigiCert's service answers on plain http only (https was refused when tried on 28 November 2026). The fingerprint
     and nonce travel in the clear; they reveal nothing about the record, and a forged reply fails the signature check. */
  { id: 'digicert', name: 'DigiCert', url: 'http://timestamp.digicert.com', qualified: false, encrypted: false,
    anchors: [{ name: 'DigiCert Trusted Root G4', sha256: '552f7bdcf1a7af9e6ce672017f4f12abf77240c78e761ac203d1d9d20ac89988',
      source: 'https://cacerts.digicert.com/DigiCertTrustedRootG4.crt', fetched: '2026-11-28', notAfter: '2038-01-15',
      der: 'MIIFkDCCA3igAwIBAgIQBZsbV56OITLiOQe9p3d1XDANBgkqhkiG9w0BAQwFADBiMQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3d3cuZGlnaWNlcnQuY29tMSEwHwYDVQQDExhEaWdpQ2VydCBUcnVzdGVkIFJvb3QgRzQwHhcNMTMwODAxMTIwMDAwWhcNMzgwMTE1MTIwMDAwWjBiMQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3d3cuZGlnaWNlcnQuY29tMSEwHwYDVQQDExhEaWdpQ2VydCBUcnVzdGVkIFJvb3QgRzQwggIiMA0GCSqGSIb3DQEBAQUAA4ICDwAwggIKAoICAQC/5pBzaN675F1KPDAiMGkz7MKnJS7JIT3yithZwuEppz1Yq3aaza57G4QNxDAf8xukOBbrVsaXbR2rsnnyyhHS5F/WBTxSD1Ifxp4VpX6+n6lXFllVcq9ok3DCsrp1mWpzMpTREEQQLt+C8weE5nQ7bXHiLQwb7iDVySAdYyktzuxeTsiT+CFhmzTrBcZe7FsavOvJz82sNEBfsXpm7nfISKhmV1efVFiODCu3T6cw2Vbuyntd463JT17lNecxy9qTXtyOj4DatpGYQJB5w3jHtrHEtWoYOAMQjdjUN6QuBX2I9YI+EJFwq1WCQTLX2wRzKm6RAXwhTNS8rhsDdV14Ztk6MUSaM0C/CNdaSaTC5qmgZ92kJ7yhTzm1EVgX9yRcRo9k98FpiHaYdj1ZXUJ2h4mXaXpI8OCiEhtmmnTK3kse5w5jrubU75KSOp493ADkRSWJtppEGSt+wJS00mFt6zPZxd9LBADMfRyVw4/3IbKyEbe7f/LVjHAsQWCqsWMYRJUadmJ+9oCw++hkpjPRiQfhvbfmQ6QYuKZ3AeEPlAwhHbJUKSWJbOUOUlFHdL4mrLZBdd56rF+NP8m800ERElvlEFDrMcXKchYiCd98THU/Y+whX8QgUWtvsauGi0/C1kVfnSD8oR7FwI+isX4KJpn15GkvmB0t9dmpsh3lGwIDAQABo0IwQDAPBgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQU7NfjgtJxXWRM3y5nP+e6mK4cD08wDQYJKoZIhvcNAQEMBQADggIBALth2X2pbL4XxJEbw6GiAI3jZGgPVs93rnD5/ZpKmbnJeFwMDF/k5hQpVgs2SV1EY+CtnJYYZhsjDT156W1r1lT40jzBQ0CuHVD1UvyQO7uYmWlrx8GnqGikJ9yd+SeuMIW59mdNOj6PWTkiU0TryF0Dyu1Qen1iIQqAyHNm0aAFYF/opbSnr6j3bTWcfFqK1qI4mfN4i/RN0iAL3gTujJtHgXINwBQy7zBZLq7gcfJW5GqXb5JQbZaNaHqasjYUegbyJLkJEVDXCLG4iXqEI2FCKeWjzaIgQdfRnGTZ6iahixTXTBmyUEFxPT9NcCOGDErcgdLMMpSEDQgJlxxPwO5rIHQw0uA5NBCFIRUBCOhVMt5xSdkoF1BN5r5N0XWs0Mr7QbhDparTwwVETyw2m+L64kW4I1NsBm9nVX9GtUw/bihaeSbSpKhil9Ie4u1Ki7wb/UdKDd9nZn6yW0HQO+T0O/QEY+nvwlQAUaCKKsnOeMzV6ocEGLPOr0mIr/OSmbaz5mEP0oUA51Aa5BuVnRmhuZyxm7EAHu/QD09CbMkKvO5D+jpxpchNJqU1/YldvIViHTLSoCtU7ZpXwdv6EM8Zt4tKG48BtieVU+i2iW1bvGjUI+iLUaJW+fCmgKDWHrO8Dw9TdSmq6hN35N6MgSGtBxBHEa2HPQfRdbzP82Z+' }] },
  { id: 'freetsa', name: 'FreeTSA', url: 'https://freetsa.org/tsr', qualified: false, encrypted: true,
    anchors: [{ name: 'www.freetsa.org (Free TSA Root CA)', sha256: 'a6379e7cecc05faa3cbf076013d745e327bbbaa38c0b9af22469d4701d18aabc',
      source: 'https://freetsa.org/files/cacert.pem', fetched: '2026-11-28', notAfter: '2041-03-07',
      der: 'MIIH/zCCBeegAwIBAgIJAMHphhYNqOmAMA0GCSqGSIb3DQEBDQUAMIGVMREwDwYDVQQKEwhGcmVlIFRTQTEQMA4GA1UECxMHUm9vdCBDQTEYMBYGA1UEAxMPd3d3LmZyZWV0c2Eub3JnMSIwIAYJKoZIhvcNAQkBFhNidXNpbGV6YXNAZ21haWwuY29tMRIwEAYDVQQHEwlXdWVyemJ1cmcxDzANBgNVBAgTBkJheWVybjELMAkGA1UEBhMCREUwHhcNMTYwMzEzMDE1MjEzWhcNNDEwMzA3MDE1MjEzWjCBlTERMA8GA1UEChMIRnJlZSBUU0ExEDAOBgNVBAsTB1Jvb3QgQ0ExGDAWBgNVBAMTD3d3dy5mcmVldHNhLm9yZzEiMCAGCSqGSIb3DQEJARYTYnVzaWxlemFzQGdtYWlsLmNvbTESMBAGA1UEBxMJV3VlcnpidXJnMQ8wDQYDVQQIEwZCYXllcm4xCzAJBgNVBAYTAkRFMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAtgKODjAy8REQ2WTNqUudAnjhlCrpE6qlmQfNppeTmVvZrH4zutn+NwTaHAGpjSGv4/WRpZ1wZ3BRZ5mPUBZyLgq0YrIfQ5Fx0s/MRZPzc1r3lKWrMR9sAQx4mN4z11xFEO529L0dFJjPF9MD8Gpd2feWzGyptlelb+PqT+++fOa2oY0+NaMM7l/xcNHPOaMz0/2olk0i22hbKeVhvokPCqhFhzsuhKsmq4Of/o+t6dI7sx5h0nPMm4gGSRhfq+z6BTRgCrqQG2FOLoVFgt6iIm/BnNffUr7VDYd3zZmIwFOj/H3DKHoGik/xK3E82YA2ZulVOFRW/zj4ApjPa5OFbpIkd0pmzxzdEcL479hSA9dFiyVmSxPtY5ze1P+BE9bMU1PScpRzw8MHFXxyKqW13Qv7LWw4sbk3SciB7GACbQiVGzgkvXG6y85HOuvWNvC5GLSiyP9GlPB0V68tbxz4JVTRdw/Xn/XTFNzRBM3cq8lBOAVt/PAX5+uFcv1S9wFE8YjaBfWCP1jdBil+c4e+0tdywT2oJmYBBF/kEt1wmGwMmHunNEuQNzh1FtJY54hbUfiWi38mASE7xMtMhfj/C4SvapiDN837gYaPfs8x3KZxbX7C3YAsFnJinlwAUss1fdKar8Q/YVs7H/nU4c4Ixxxz4f67fcVqM2ITKentbCMCAwEAAaOCAk4wggJKMAwGA1UdEwQFMAMBAf8wDgYDVR0PAQH/BAQDAgHGMB0GA1UdDgQWBBT6VQ2MNGZRQ0z357OnbJWveuaklzCBygYDVR0jBIHCMIG/gBT6VQ2MNGZRQ0z357OnbJWveuakl6GBm6SBmDCBlTERMA8GA1UEChMIRnJlZSBUU0ExEDAOBgNVBAsTB1Jvb3QgQ0ExGDAWBgNVBAMTD3d3dy5mcmVldHNhLm9yZzEiMCAGCSqGSIb3DQEJARYTYnVzaWxlemFzQGdtYWlsLmNvbTESMBAGA1UEBxMJV3VlcnpidXJnMQ8wDQYDVQQIEwZCYXllcm4xCzAJBgNVBAYTAkRFggkAwemGFg2o6YAwMwYDVR0fBCwwKjAooCagJIYiaHR0cDovL3d3dy5mcmVldHNhLm9yZy9yb290X2NhLmNybDCBzwYDVR0gBIHHMIHEMIHBBgorBgEEAYHyJAEBMIGyMDMGCCsGAQUFBwIBFidodHRwOi8vd3d3LmZyZWV0c2Eub3JnL2ZyZWV0c2FfY3BzLmh0bWwwMgYIKwYBBQUHAgEWJmh0dHA6Ly93d3cuZnJlZXRzYS5vcmcvZnJlZXRzYV9jcHMucGRmMEcGCCsGAQUFBwICMDsaOUZyZWVUU0EgdHJ1c3RlZCB0aW1lc3RhbXBpbmcgU29mdHdhcmUgYXMgYSBTZXJ2aWNlIChTYWFTKTA3BggrBgEFBQcBAQQrMCkwJwYIKwYBBQUHMAGGG2h0dHA6Ly93d3cuZnJlZXRzYS5vcmc6MjU2MDANBgkqhkiG9w0BAQ0FAAOCAgEAaK9+v5OFYu9M6ztYC+L69sw1omdyli89lZAfpWMMh9CRmJhM6KBqM/ipwoLtnxyxGsbCPhcQjuTvzm+ylN6VwTMmIlVyVSLKYZcdSjt/eCUN+41K7sD7GVmxZBAFILnBDmTGJmLkrU0KuuIpj8lI/E6Z6NnmuP2+RAQSHsfBQi6sssnXMo4HOW5gtPO7gDrUpVXID++1P4XndkoKn7Svw5n0zS9fv1hxBcYIHPPQUze2u30bAQt0n0iIyRLzaWuhtpAtd7ffwEbASgzB7E+NGF4tpV37e8KiA2xiGSRqT5ndu28fgpOY87gD3ArZDctZvvTCfHdAS5kEO3gnGGeZEVLDmfEsv8TGJa3AljVa5E40IQDsUXpQLi8G+UC41DWZu8EVT4rnYaCw1VX7ShOR1PNCCvjb8S8tfdudd9zhU3gEB0rxdeTy1tVbNLXW99y90xcwr1ZIDUwM/xQ/noO8FRhm0LoPC73Ef+J4ZBdrvWwauF3zJe33d4ibxEcb8/pz5WzFkeixYM2nsHhqHsBKw7JPouKNXRnl5IAE1eFmqDyC7G/VT7OF669xM6hbUt5G21JE4cNK6NNucS+fzg1JPX0+3VhsYZjj7D5uljRvQXrJ8iHgr/M6j2oLHvTAI2MLdq2qjZFDOCXsxBxJpbmLGBx9ow6ZerlUxzws2AWv2pk=' }] },
].map(s => Object.freeze({ ...s, anchors: Object.freeze(s.anchors.map(a => Object.freeze(a))) })));

const MAX_REPLY = 1 << 20;        /* bytes of a reply, as readResponse */
export const SEND_CAP_MS = 35000;  /* one call may take this long at most here (the Rust side stops at 30 s) */

/* The anchors of one service as DER bytes. Each is hashed again and refused unless it is the certificate named
   above, so a damaged copy of this file cannot quietly trust something else. */
export async function anchorsOf(service) {
  const s = SERVICES.find(x => x === service || x.id === service);
  if (!s) fail('service-not-listed', 'Not a timestamp service on the list.');
  const out = [];
  for (const a of s.anchors) {
    let der;
    try { der = Uint8Array.from(atob(a.der), c => c.charCodeAt(0)); } catch { fail('bad-trust-anchor', 'The stored certificate of ' + s.name + ' is unreadable.'); }
    if (toHex(await digest('SHA-256', der)) !== a.sha256) fail('bad-trust-anchor', 'The stored certificate of ' + s.name + ' is not the one recorded.');
    out.push(der);
  }
  return out;
}

/* ---------- which failures let the next service be tried ---------- */
/* Only these: the service could not be reached (the codes of seal_net.rs for a failed connection) or it answered
   with a refusal (an http status other than 200, or the RFC 3161 status "rejection" and above, readResponse's code
   'refused'). Everything else stops: a reply that is too large, malformed, wrongly signed, for another fingerprint
   or nonce (a bad reply), and the person's own "no" (consent codes), which is not a reason to ask someone else. */
const UNREACHED = new Set(['seal-net-timeout', 'seal-net-connect', 'seal-net-host-not-found', 'seal-net-tls',
  'seal-net-redirect-refused', 'seal-net-too-many-redirects', 'seal-net-https-only']);
export const triesNext = code => UNREACHED.has(code) || /^seal-net-status-\d{3}$/.test(code) || code === 'refused';
const CODE = /^[a-z0-9-]{1,64}$/;
/* the code of whatever `send` threw (Tauri rejects with the Rust string); anything else is not shown */
const codeOf = e => { const c = typeof e === 'string' ? e : (e && typeof e.code === 'string' ? e.code : ''); return CODE.test(c) ? c : 'seal-net-failed'; };

function bodyOf(got) {
  if (got instanceof Uint8Array) { if (got.length > MAX_REPLY) fail('bad-reply', 'The reply is too large to be a timestamp.'); return got; }
  const b = got && typeof got === 'object' ? got.body : null;   /* the NetReply of tsa_request: bytes as base64 */
  if (typeof b !== 'string' || b.length > Math.ceil(MAX_REPLY / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b)) fail('bad-reply', 'The reply is not timestamp bytes.');
  try { return Uint8Array.from(atob(b), c => c.charCodeAt(0)); } catch { return fail('bad-reply', 'The reply is not timestamp bytes.'); }
}
function capped(promise, ms, timer) {
  return new Promise((resolve, reject) => {
    const t = timer.set(() => reject('seal-net-timeout'), ms);
    Promise.resolve(promise).then(v => { timer.clear(t); resolve(v); }, e => { timer.clear(t); reject(e); });
  });
}
const REAL_TIMER = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t) };

/* The tests-only nonce of requestStamp and createQueue: undefined (the normal case: a fresh one is made), or bytes
   given together with testNonce: true. false, null or anything else is refused, so the nonce check cannot be
   switched off through this option (fix round, 28 November 2026). */
export function testNonce(o) {
  if (o.nonce === undefined && o.testNonce === undefined) return undefined;
  if (o.testNonce !== true || !(o.nonce instanceof Uint8Array) || o.nonce.length < 8 || o.nonce.length > 32) fail('bad-nonce', 'A fixed nonce is for tests only: 8 to 32 bytes, with testNonce: true.');
  return o.nonce.slice();
}

/* Asks the services in turn for a timestamp of one fingerprint.
   opts: hash (Uint8Array, 64 bytes: the SHA-512 to stamp; nothing else is ever sent),
         send (async (service, der) => the reply: a Uint8Array, or the NetReply of tsa_request ({ body: base64, ... });
               it rejects with a code, as the Rust command does),
         services (optional: ids from SERVICES, in the order to try; default all three),
         before (optional async (service): called just before each send; the waiting list paces sends with it),
         log (optional (attempt): called once for every network call, so the screen can show each one),
         now, timer (optional: a clock and { set, clear }, for tests),
         nonce with testNonce: true (tests only: the nonce to send, 8 to 32 bytes, so a stored real reply can answer.
               Without both, every service asked gets a fresh random nonce. It can never switch the nonce off).
   Each attempt: { service, url, started (ms since 1970), ms, size (bytes received, or null), outcome ('ok' or a code) }.
   Returns { ok: true, service, reply, nonce, roots, time, result (what readResponse returned), attempts }
        or { ok: false, reason, code, service, attempts } where reason is
           'unreachable' (every service tried could not be reached or refused: try again later),
           'bad-reply'   (service sent a reply that failed a check: show it; no other service was asked after it),
           'stopped'     (the call was not made or not allowed, for example the person said no). */
export async function requestStamp(opts) {
  const o = opts || {}, hash = o.hash;
  if (!(hash instanceof Uint8Array) || hash.length !== 64) fail('bad-hash', 'requestStamp needs the 64-byte SHA-512 fingerprint.');
  if (typeof o.send !== 'function') fail('bad-send', 'requestStamp needs send(service, der).');
  const ids = o.services === undefined ? SERVICES.map(s => s.id) : o.services;
  if (!Array.isArray(ids) || !ids.length || ids.length > SERVICES.length || new Set(ids).size !== ids.length) fail('service-not-listed', 'services must name services on the list, each once.');
  const chosen = ids.map(id => SERVICES.find(s => s.id === id) || fail('service-not-listed', 'Not a timestamp service on the list.'));
  const fixed = testNonce(o);
  const now = o.now || Date.now, timer = o.timer || REAL_TIMER, attempts = [];
  const note = a => { attempts.push(a); if (o.log) { try { o.log({ ...a }); } catch { /* a failing display never changes the outcome */ } } };
  let last = null;
  for (const s of chosen) {
    const roots = await anchorsOf(s);
    const req = buildRequest({ hash, alg: 'SHA-512', nonce: fixed });   /* undefined: a fresh nonce for every service asked */
    if (!(req.nonce instanceof Uint8Array) || !req.nonce.length) fail('bad-nonce', 'A request must carry a nonce.');
    if (o.before) await o.before(s);
    const a = { service: s.id, url: s.url, started: now(), ms: null, size: null, outcome: null };
    let got;
    try { got = await capped(o.send(s, req.der.slice()), SEND_CAP_MS, timer); }
    catch (e) {
      a.ms = now() - a.started; a.outcome = last = codeOf(e); note(a);
      if (triesNext(last)) continue;
      return { ok: false, reason: 'stopped', code: last, service: s.id, attempts };
    }
    a.ms = now() - a.started;
    try {
      const reply = bodyOf(got);
      a.size = reply.length;
      const result = await readResponse(reply, { hash, alg: 'SHA-512', nonce: req.nonce, roots });
      a.outcome = 'ok'; note(a);
      return { ok: true, service: s.id, reply, nonce: req.nonce, roots, time: result.time, result, attempts };
    } catch (e) {
      a.outcome = last = e instanceof SealError ? e.code : 'bad-reply'; note(a);
      if (last === 'refused') continue;   /* the service's own "no" (status 2 and above) */
      return { ok: false, reason: 'bad-reply', code: last, service: s.id, attempts };
    }
  }
  return { ok: false, reason: 'unreachable', code: last, service: null, attempts };
}
