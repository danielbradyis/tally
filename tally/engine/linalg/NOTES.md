# Tally linear algebra (`tally/engine/linalg/`): faer in WebAssembly
Built 18 November 2026 on `claude/tally-engine-linalg`. Not loaded by Tally yet. rustc 1.97.0, faer 0.24.4, Node 22.23, Chromium 157.
## How to test (from this folder)
    npm test                       # 46 tests against test/refs.json; needs only Node (pkg/ is committed)
    REPORT=1 npm test              # also writes results/digits.md
    node measure/measure.mjs       # size, load time, security policy in Chromium -> results/measure.json
    ./build.sh                     # rebuild pkg/tally_linalg.wasm (rustup target add wasm32-unknown-unknown); cargo test: 2 unit tests
    python3 test/make_refs.py      # remake the references (pip install mpmath; development only)
## Layout
`src/lib.rs` (C interface, column-major, no panics) · `linalg.mjs` (hand-written loader: rows in, rows out) · `pkg/` (built wasm) ·
`test/` (generator, references, tests) · `measure/` · `results/` · `LICENCES.md` (39 crates, all MIT or MIT/Apache-2.0).
## Interface (`const la = await loadLinalg(bytes | Response | URL)`)
`qr(X, {tol})` -> rank, pivot, R · `lstsq(X, y, {tol})` -> rank, pivot, aliased, coefficients, residuals, rss, R, xtxInv ·
`cholesky(A)` -> `{ok, L}` · `eigSym(A)` -> values (ascending), vectors · `svd(A)` -> s (descending), U, V (thin).
Rank: the count of leading |R[j][j]| > tol x |R[0][0]|; default tol max(n, p) x 2^-52 (numpy's rule). Callers pass 1e-7 on unit columns ("Rank rule" below).
Aliased columns: coefficient NaN (0 in the fit), NaN rows and columns in xtxInv. Bad input throws TypeError.
## Checked (mpmath, 50 digits, 25 rectangular and 16 symmetric matrices; table in `results/digits.md`)
- Hilbert to 10 (condition 1.6e13), Vandermonde, near-dependent columns to 1e-11, six rank-deficient cases, 3 by 5, 1 by 1.
- Residuals, rss, singular values, eigenvalues, R'R, rebuilds, orthogonality: 14.6 digits or more on every matrix.
- Coefficients, (X'X)^-1, R, L: at least 15.65 - log10(condition) - 2 digits (4.2 and 3.9 on Hilbert 10, as theory allows).
- Reviewer (Sonnet): round 1 FAIL (32-bit size wrap in `lstsq` at 65,536 columns); fixed, tested, round 2 PASS (over 1,448 columns refused).
- Rank correct on all 25. Cholesky flag correct wherever the answer is clear in doubles (indefinite, negative, singular fail).
- Deliberate error: an adapter passing the transpose fails coefficients, xtxInv, R'R, rebuilds, L; a symmetric input still passes.
- Size: wasm 353,333 bytes (113,328 gzip) + loader 6,631 (2,333) = 359,964 (115,661 gzip). `opt-level` s beat z and 3.
- Load: Node 0.8 ms median (3.0 first); Chromium 7 ms median. lstsq 200 by 10: 0.28 ms. No wasm imports. Policy: fails under `script-src 'self'`; runs with `'wasm-unsafe-eval'` added. No eval, no generated glue, no wasm-bindgen.
## Not done, not checked
- Rank depends on column scale (a column 1e16 times smaller reads as dependent; tested): the linear model must scale columns first.
- Checked against R 4.3.3 in `test/r_check.test.mjs` (R checks 2). Not run in WebKit, Firefox or Tauri. No wasm-opt. cargo-deny not run.
- Pivot order is faer's: it matched the mpmath reference on 24 of 25 matrices (R compared entry by entry there).
- Sparse Cholesky (mixed models) not built: faer `sparse-linalg` is off. Each call copies through arrays of rows (fine for small).
## Choices
- faer 0.24.4 (latest), not the trial's 0.22: `std` and `linalg` only. Plain C exports, so wasm-bindgen is dropped (one less dependency).
- Started from `claude/tally-engine-choice` as the brief says (STATE.md rule 1 says `tally-consolidated`).
- The loader refuses a matrix that is not symmetric (1e-10 relative) for Cholesky and eigen, since only the lower triangle is read.
## Next, in order
1. Linear model on `lstsq`: scale columns to unit norm, undo it in coefficients and xtxInv; tol 1e-7 to match R; check against R.
2. cargo-deny and reading the licence texts; add the crates to `tally/THIRD_PARTY_LICENSES.md` when Tally loads the module.
3. WebKit and Firefox run; Tauri policy with `'wasm-unsafe-eval'`. 4. wasm-opt for size. 5. Levenberg-Marquardt on `qr`.
6. Sparse Cholesky for mixed models (measure the size of `sparse-linalg` first).
## Rank rule (decided 2026-11-19, branch claude/tally-engine-linalg-rank; pinned in `test/rank_rule.test.mjs`)
- Tally: faer pivoted QR, greedy pivot (largest remaining column norm, as LAPACK dgeqp3); rank = number of leading
  |R[j][j]| > tol |R[0][0]|. Callers (lm, glm, mixed, multivariate) scale columns to unit length and pass 1e-7.
- R `qr()` default (LINPACK dqrdc2, tol 1e-7, used by `lm`/`glm`): left to right, kept columns never reordered; a column
  is moved to the end when its residual norm (after the earlier kept columns) is below tol x its own original norm.
  `qr(LAPACK = TRUE)` (dgeqp3) always reports full rank, min(n, p). `Matrix::rankMatrix` default: SVD, tol max(n, p) eps sigma1 (8/10/11 on Hilbert).
- Exact difference: on unit columns both compare the same quantity (a residual norm) with 1e-7, so scale drops out; only
  the order differs. Greedy pivoting usually reveals rank (|R[k][k]| near sigma_k), though not always (Kahan-type matrices);
  left to right can accept a column whose residual is just above 1e-7 while the trailing space is degenerate. Hilbert
  8/10/12 at 1e-7: Tally 6/7/7 (raw and unit), R 7/8/8, singular values above 1e-7 sigma1 on unit columns 6/7/7. Hilbert 8,
  unit columns: Tally |R_jj| 1 .477 .0446 .00256 1.9e-4 3.3e-6 7.9e-8 4.9e-10; R's left-to-right residuals 1 .204 .0216
  .00165 9.6e-5 4.3e-6 1.43e-7 3.1e-9.
- Agree: exact aliasing (factor dummies, duplicated or summed columns; residual about 1e-16) and near dependence a decade
  from 1e-7 (eps 1e-5, 1e-6 estimable; 1e-8, 1e-9 aliased; R agrees on its own 40 by 5 matrices at eps 1e-6, 1e-8, 1e-9 and
  on the stored cases `near`, `deficient`). Review (Opus, one round): PASS.
- Decision: keep Tally's rule (independent Opus check, one round: keeping it is right; wording corrected as below). The
  two may differ only when residuals or singular values lie within a small factor of 1e-7 (condition about 1e7 or worse,
  where at most about 9 digits of a coefficient survive). Tally then usually aliases more columns than R (one more on
  Hilbert); neither the sign nor a gap of one is guaranteed when several singular values cluster near 1e-7. lm chooses
  which columns go left to right (`keepLeftmost`), as R does. Exact R parity would need a sequential mode here (lm's lstsq
  loop re-truncates to the greedy rank); optional, not built.
## Open for the manager (other folders; not changed here)
- gee/gee.mjs:162 runs `la.qr` on raw X: rank is then relative to the largest column, so a full-rank design whose column
  norms differ by about 1e7 is refused as `rank-lost` (checked: intercept with a column near 4e8 gives rank 1). R would fit
  it. Scale columns to unit length first, as lm does; same at gee.mjs:259 (start values).
- multivariate/repeated.mjs:139 (`lstsq(X0, ...)`) and mixed/repeated.mjs:270 (start values) also pass raw columns.
