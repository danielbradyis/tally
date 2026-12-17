# Crates in tally-linalg and their licences

From `cargo tree --target wasm32-unknown-unknown -e normal --format "{p}|{l}"` on Cargo.lock, 18 November 2026: faer and everything it pulls in (procedural macros run at build time only). All are licences AGENTS.md rule 3 allows; dual licences are used under MIT. Licence fields only: cargo-deny not run and the licence texts not read (still open from `tally/engine-trial/CHOICE.md`, item 4). Tests use mpmath (BSD-3-Clause) on the developer machine only; it is not shipped.

| Crate | Licence |
|---|---|
| bitflags v2.13.2 | MIT OR Apache-2.0 |
| bytemuck v1.25.2 | Zlib OR Apache-2.0 OR MIT |
| cfg-if v1.0.5 | MIT OR Apache-2.0 |
| dyn-stack v0.13.2 | MIT |
| dyn-stack-macros v0.1.3 | MIT |
| equator v0.2.2 | MIT |
| equator v0.6.0 | MIT |
| equator-macro v0.2.1 | MIT |
| equator-macro v0.6.0 | MIT |
| faer v0.24.4 | MIT |
| faer-traits v0.24.0 | MIT |
| gemm v0.19.0 | MIT |
| gemm-c32 v0.19.0 | MIT |
| gemm-c64 v0.19.0 | MIT |
| gemm-common v0.19.0 | MIT |
| gemm-f32 v0.19.0 | MIT |
| gemm-f64 v0.19.0 | MIT |
| generativity v1.2.1 | MIT OR Apache-2.0 |
| libm v0.2.16 | MIT |
| nano-gemm v0.2.2 | MIT |
| nano-gemm-c32 v0.2.1 | MIT |
| nano-gemm-c64 v0.2.1 | MIT |
| nano-gemm-core v0.2.1 | MIT |
| nano-gemm-f32 v0.2.1 | MIT |
| nano-gemm-f64 v0.2.1 | MIT |
| num-complex v0.4.6 | MIT OR Apache-2.0 |
| num-traits v0.2.19 | MIT OR Apache-2.0 |
| once_cell v1.21.4 | MIT OR Apache-2.0 |
| paste v1.0.15 | MIT OR Apache-2.0 |
| proc-macro2 v1.0.107 | MIT OR Apache-2.0 |
| pulp v0.22.3 | MIT |
| pulp-wasm-simd-flag v0.1.1 | MIT |
| qd v0.8.0 | MIT |
| quote v1.0.47 | MIT OR Apache-2.0 |
| raw-cpuid v11.6.0 | MIT |
| reborrow v0.5.5 | MIT |
| seq-macro v0.3.6 | MIT OR Apache-2.0 |
| syn v2.0.119 | MIT OR Apache-2.0 |
| unicode-ident v1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 |
