# Tally linalg crate: licence audit for faer 0.24.4 (18 November 2026)

Scope: every crate in `tally/engine/linalg/Cargo.lock` (62 packages), read-only, via `cargo metadata --locked`, a native release build's dep-info and grep of the registry source. Replaces nothing; the 0.22.6 audit is in `tally/engine-trial/LICENCES.md`. No [patch], vendor dir or .cargo config: the registry copy is the unmodified crate.

## Verdict
No GPL, LGPL, AGPL or non-commercial text. Every crate is on the rule 3 list. One exception to record: faer's Cargo field says MIT, but it embeds MPL-2.0 and BSD-3 code.

| Crates | Licence | Class |
|---|---|---|
| faer, faer-traits, gemm*, nano-gemm*, private-gemm-x86, pulp, dyn-stack, equator, reborrow, qd, libm, crunchy, interpol, raw-cpuid, sysctl, tally-linalg | MIT | Allowed |
| autocfg, bitflags, cfg-if, half, num-*, once_cell, paste, syn, quote, thiserror, libc, windows-*, others | MIT OR Apache-2.0 (use MIT) | Allowed |
| bytemuck | Zlib OR Apache-2.0 OR MIT (use MIT) | Allowed |
| zerocopy | BSD-2-Clause OR Apache-2.0 OR MIT (use MIT) | Allowed |
| byteorder, same-file, walkdir, winapi-util | Unlicense OR MIT: record as MIT | Allowed |
| unicode-ident | (MIT OR Apache-2.0) AND Unicode-3.0 | Allowed |
| faer `svd/bidiag_svd.rs`, `evd/tridiag_evd.rs` (Eigen ports) | MPL-2.0 | Allowed only unmodified; never patch faer. Compiled in (called by `thin_svd`, `self_adjoint_eigen`) |
| faer LAPACK ports (Schur, pivoted QR, LLT, Jacobi) | BSD-3-Clause | Allowed, notice needed. Compiled in |
| faer `sparse/linalg/amd.rs`, `colamd.rs` | BSD-3-Clause (SuiteSparse) | Allowed, notice. Compiled into the rlib; only sparse solvers reach them, which this crate never calls (likely removed from the wasm, not confirmed) |

## Against 0.22.6
Same four notice files and same ported modules, still unmodified. The notices now sit in faer's package root, not in the .rs files (no headers there). The LAPACK file now also lists generalised Hessenberg and Schur, and `complex_schur.rs` is covered by the LAPACK file (no separate tlapack text). Years run to 2025.

## Notices for About and THIRD_PARTY_LICENSES.md
Copy verbatim from `faer-0.24.4/` in the crates.io package: `COPYING.EIGEN.MPL2` (MPL-2.0, ported divide and conquer SVD; source at crates.io faer 0.24.4 and https://mozilla.org/MPL/2.0/), `COPYING.LAPACK.BSD` (University of Tennessee 1992-2025, University of California Berkeley 2000-2025, University of Colorado Denver 2006-2025, and any NAG line in the file), `COPYING.SUITE_SPARSE.AMD.BSD` (Davis, Amestoy, Duff, 1996-2022), `COPYING.SUITE_SPARSE.COLAMD.BSD` (Davis, 1998-2022).
Plus MIT lines: faer, faer-traits, faer-macros: sarah quiñones el kazdadi (use upstream text); gemm, nano-gemm: sarah el kazdadi; pulp, equator, reborrow: sarah; libm: "Copyright (c) 2018 Jorge Aparicio" and its Sun, FreeBSD, Sibidanov notices; bytemuck: Daniel "Lokathor" Gee; zerocopy: The Fuchsia Authors; unicode-ident: Unicode License V3, Unicode, Inc.; others as in `cargo metadata`.

## Not verified
No wasm build (target not installed), so linking is inferred from the native build. faer's LICENSE, libm sources, the full LAPACK file (the fourth holder) and the two 0.22.6 diffs were not read. `tools/check-licences.mjs`, `deny.toml` and the existing THIRD_PARTY_LICENSES.md were not checked: the checker reads only the Cargo field, so it misses the MPL-2.0 and BSD-3 above; add an explicit exception for unmodified faer.
Re-audit after any lock change and on the final wasm.
