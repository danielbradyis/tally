# Rust-made seal key fixtures (task 1, 19 November 2026)

Made by `tally/src-tauri/src/seal_key_tests.rs` (`run_flow`) through the real commands, with keyring-core's mock key
store and fixed test seeds (never written here). Regenerate with `TALLY_WRITE_FIXTURES=1 cargo test --lib fixtures` in
`tally/src-tauri`; a plain `cargo test` fails if these files differ from what the code makes.

The flow (one person, "Aoife Ní Bhriain", precomposed í): key A on "lab PC" made 2026-01-10; key B on "laptop" made
2026-02-01 and joined by A the same day; A rotated to A2 on 2027-12-20 (the old key signs A2's add event); B revoked by
A2 on 2028-03-01 with B's note, reason "lost". No event carries a stamp.

- `lists.json`: `first`, `bAlone` (B's own list before joining), `afterJoin`, `afterRotation`, `final`.
- `requests.json`: join requests `joinB`, `joinA2`. `notes.json`: revocation notes `a`, `b`, `a2`.
- `seals.json`: three seal signatures; `payload` is the canonical text signed after `label` and one 0x00 byte.
- `canonical.json`: Rust's canonical text and SHA-256 for the header, each event core, each request and note without
  `sig`, and the `keys` hash of each list (stamps null), so a canonicalisation difference shows where it is.

Base64 is RFC 4648 standard with padding. Cross-checked on 19 November 2026 against `tally/seal`'s `canonicalBytes`
and Node's own Ed25519 verifier: 45 of 45 checks agree (chain, every signature, key IDs, keys hash).

`nfc.json` (19 November 2026, test `fixtures_nfc_names`): one key (seed "nfc"), with "Cafe" + U+0301 typed decomposed in the
owner ("Café Ní Bhriain") and the label ("Café PC"), made 2026-01-10, with its revocation note and a join request of
2026-01-11. `typed` holds the text as typed; Rust stores and signs it in NFC (tally/seal/NOTES.md, Common rules).
