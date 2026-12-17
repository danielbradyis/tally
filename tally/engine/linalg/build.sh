#!/bin/sh
# Builds pkg/tally_linalg.wasm. Needs: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")"
cargo build --release --locked --target wasm32-unknown-unknown
mkdir -p pkg
cp target/wasm32-unknown-unknown/release/tally_linalg.wasm pkg/tally_linalg.wasm
