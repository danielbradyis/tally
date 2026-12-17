# Security review of seal task 2 (18 November 2026)
Reviewer: code-security-reviewer agent (`.claude/agents/`), one round, independent. Briefed with the diff
`git diff 53453188..356e74d -- tally/seal/` and the five points below, not told what to conclude. Verdict word for word:

---

VERDICT: PASS

I ran `node --test` in tally/seal and all 36 tests pass. I also wrote throwaway probes under the scratchpad folder and edited nothing in the project.

1. PASS, signature binding. I flipped every byte of sectigo.tsr, digicert.tsr and local-ecdsa.tsr, once or twice each with different XOR values (about 21,000 variants), and passed each variant to `readResponse` or `checkStamp`. I took the original result as the baseline for time, serial and signer certificate. No accepted variant changed time, serial, policy or signer certificate. No change inside the signer certificate's bytes was accepted. In the two real tokens, the only accepted change in the SignerInfo region was one byte at offset 3709 (sectigo) or 5297 (digicert). That byte is the NULL tag in the unsigned digestAlgorithm parameters and has no effect (Polish).
   - The signature is checked over the signed attributes re-tagged to SET (seal.mjs:261). DER shortest-length form is enforced (seal.mjs:143), so the re-encoding is exact.
   - The messageDigest attribute binds the signed content (seal.mjs:352).
   - A swapped certificate is caught by the ESS hash check (seal.mjs:222-235) and the issuer/serial check (seal.mjs:247-250). The existing test covers the same-key swap, and the ESS hash makes it fail.
2. PASS, with a Polish caveat.
   - Unknown signature OIDs, curves and keys fail with `unsupported-signature`. The tables are read through the `own()` helper (seal.mjs:71), so inherited names like `constructor` and `__proto__` are not found. I confirmed `alg` 'constructor' and '__proto__' give `bad-hash-name`.
   - SHA-1 signatures, RSA-PSS and other curves are not in `SIGS` and `CURVES`.
   - RSA keys under 2048 bits are refused (seal.mjs:284).
   - Caveat (Polish): the RSA public exponent is not checked. WebCrypto imports a 2048-bit key with e=1 or e=3 (probe k.mjs), and with e=1 a signature is forgeable without the private key. It gives a forger nothing today, because the chain is unchecked and anyone can make a certificate anyway. Smallest fix: refuse an exponent below 65537, taken from `key.algorithm.publicExponent`.
3. PASS.
   - The result has `signer.link`, which is 'ess-v1-sha1' only when no ESS v2 attribute is present (seal.mjs:321).
   - If both v1 and v2 are present, both must match the same certificate (seal.mjs:233-234), so a downgrade cannot pass.
   - The README states the v1 case (README lines 56-58 in the new file).
   - A forger gains nothing from the SHA-1 link today, since they can supply their own certificate. A later chain check must treat 'ess-v1-sha1' as weaker.
   - Polish: SHA-1 is not in `notChecked`, so a caller must read `signer.link` itself.
4. PASS. `CHECKED` and `NOT_CHECKED` are accurate (seal.mjs:205-206). The README says "not yet verified, never verified", and NOTES.md:11 and the JSDoc at seal.mjs:301-303 agree. The word "verified" appears only in negated or instructional wording. Messages like `bad-signature` say "not signed by the certificate inside it", and none claim chain or identity. Polish: the `weak-key` message says "too short to trust", which is slightly more than it checks.
5. PASS.
   - The ~21,000 byte mutations, truncations every 7 bytes, and 600 random multi-byte mutations produced 0 errors that were not a `SealError`.
   - Wrong input types (null, string, array, Buffer, ArrayBuffer) and bad `expect` values (undefined, `alg` '__proto__' or 'constructor', nonce as string, array or `true`) all gave a `SealError`.
   - A 1 MB input of tiny sequences returned `bad-reply` in 70 ms, so no hang.
   - Nesting is capped at 32, certificates at 16 and size at 1 MB.

Other findings, all Polish (none block):
- seal.mjs:247: the signer id (sid) must be issuerAndSerialNumber. A SubjectKeyIdentifier signer is refused as `unsupported-signer`, so a valid token from some authorities would be refused. This is honest (it fails closed), but should go in NOTES.
- seal.mjs:270-278: ECDSA r and s are accepted with non-minimal integer encodings (malleability only; the signature still verifies).
- SignerInfo version and the digestAlgorithm parameters are unchecked, as above.
- I did not run it in a browser; the README says so.
