// Builds the full page (Tally.html, from build.mjs) and copies it to web/index.html, the folder Tauri serves, so the
// installer packs the full page: every question, result, figure, report and seal screen. The trial packs the full
// page (Daniel, 29 Nov 2026); the new stats page (Tally-stats.html, build-stats.mjs) stays built and tested and joins
// later. Runs automatically before `tauri dev` and `tauri build`. Fails if the copy is not the full page.
import { copyFileSync, mkdirSync, renameSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync(process.execPath, ['build.mjs'], { stdio: 'inherit' });
const page = readFileSync('Tally.html', 'utf8');
if (!page.includes('<title>Tally</title>') || !page.includes('window.TALLY_LESSONS=') || page.includes('window.TS_EXAMPLES')) { console.error('prepare-web.mjs: Tally.html is not the full page'); process.exit(1); }
mkdirSync('web', { recursive: true });
copyFileSync('Tally.html', `web/index.html.${process.pid}.tmp`); renameSync(`web/index.html.${process.pid}.tmp`, 'web/index.html');
console.log('Copied "Tally.html" to web/index.html');
