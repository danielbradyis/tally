// The same engine checks as stats.test.mjs, run on the copy of the engine built into Tally.html, so the
// page people use is the page that was checked (docs/DECISIONS.md, 2026-10-18: a port is checked twice).
process.env.TALLY_ENGINE = 'page';
await import('./stats.test.mjs');
