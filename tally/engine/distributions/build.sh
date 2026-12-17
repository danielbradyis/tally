#!/usr/bin/env bash
# Builds module/tally_dist.wasm. Needs emscripten (em++) on PATH and BOOST_MATH pointing at a
# Boost.Math checkout at tag boost-1.92.0 (headers only; nothing from Boost is copied here
# except its licence text in src/).
set -euo pipefail
cd "$(dirname "$0")"
: "${BOOST_MATH:?set BOOST_MATH to the Boost.Math checkout}"
OPT="${OPT:--O3}"
OUT="${OUT:-module/tally_dist.wasm}"
em++ "$OPT" -std=c++17 -fno-exceptions -fno-rtti -I "$BOOST_MATH/include" \
  src/tally_dist.cpp -o "$OUT" \
  -sSTANDALONE_WASM=1 --no-entry -sALLOW_MEMORY_GROWTH=0 -sINITIAL_MEMORY=1048576 -sSTACK_SIZE=65536
