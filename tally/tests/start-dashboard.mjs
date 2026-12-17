// Page tests written before the clean launch (job ux-clean-launch, 10 Dec 2026) start where Tally used to start: the
// Projects dashboard, with no Start window. Each page is told so before its scripts run (shell.js TALLY_START_DASHBOARD).
// The clean launch itself is tested in clean-launch-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
export const dashFirst = async page => { await page.addInitScript(() => { window.TALLY_START_DASHBOARD = true; }); return page; };
