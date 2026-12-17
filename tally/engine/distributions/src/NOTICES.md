# Third-party code in `tally_dist.wasm`

From the licence audit (`origin/claude/tally-engine-licences:tally/engine-trial/LICENCES.md`) and the header list of this build (`../results/compiled-headers.txt`, 756 headers).

| Code | Version | Licence | Notice |
|---|---|---|---|
| Boost.Math (130 headers, standalone, headers only) | 1.92.0, tag `boost-1.92.0`, commit f12be76 | BSL-1.0 | Full text in `BOOST_LICENSE_1_0.txt`. Every one of the 130 headers carries the BSL notice (checked by grep). Holders: John Maddock, Paul A. Bristow, Matt Borland, Christopher Kormanyos, Nikhar Agrawal, Johan Rade, Bruno Lalande, Peter Dimov, Thomas Mang, Ryan Elandt (2005-2024). The compiled wasm needs no notice; it is listed anyway. |
| Emscripten (compiler, system library glue) | 7.0.0 | MIT or NCSA | For About and `THIRD_PARTY_LICENSES.md`. |
| libc++, compiler-rt, clang headers | LLVM, clang 24 | Apache-2.0 WITH LLVM-exception | None needed for object code. |
| musl libc | as in emscripten 7.0.0 | MIT | Public headers need no notice. |
| dlmalloc, WASI `api.h` | as in emscripten 7.0.0 | CC0 1.0 | None. |

No Boost source is stored in this folder: the build reads a checkout of the tag (see `../build.sh`). Not shipped, development only, numbers only: mpmath (BSD-3-Clause), SciPy (BSD-3-Clause), R (GPL; run as a separate program to print reference numbers, never linked, read or copied).

BSL-1.0 is allowed by AGENTS.md rule 3 (any MIT-compatible licence, credited and in the CI check); no separate approval is needed. Still owed before a release: these notices in About and `tally/THIRD_PARTY_LICENSES.md`, BSL-1.0 and CC0 in the CI licence check, and a re-audit of the final wasm.
