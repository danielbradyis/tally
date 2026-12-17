# Fixtures for tests/prism-pzfx.test.mjs

Byte-for-byte copies of the five sample files in `tally/docs/jobs/prism-samples/files/`, with that folder's
`PROVENANCE.md` (source, pinned commit, licence, date, SHA-256 of each) and `LICENSES.md` (the licence texts,
word for word). MIT (sbp, lungcancer, geneY, exponential-decay) and Apache-2.0 (Fig2) only; none is GraphPad's
sample data and none was made with a Prism licence held by this project. Never edit them: the tests check their
SHA-256 against PROVENANCE.md.
