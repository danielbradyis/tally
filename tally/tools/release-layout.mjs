// Lays out Releases/Tally: the installer and the trial guide, nothing else (Tally is install only, AGENTS.md rule 5).
// Files of an older version move to "Older versions" (nothing is deleted). MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';

export function layoutRelease({ out, version, setup, guide }) {
  fs.mkdirSync(out, { recursive: true });
  const older = path.join(out, 'Older versions');
  for (const f of fs.readdirSync(out)) {
    const m = /^Tally (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\s+Setup\.exe$/.exec(f);
    if (m && m[1] !== version) { fs.mkdirSync(older, { recursive: true }); fs.renameSync(path.join(out, f), path.join(older, f)); }
  }
  const setupName = `Tally ${version} Setup.exe`;
  fs.copyFileSync(setup, path.join(out, setupName));
  const outFiles = [setupName];
  if (guide) {
    fs.writeFileSync(path.join(out, 'TRIAL-GUIDE.html'), guide);
    outFiles.push('TRIAL-GUIDE.html');
  } else if (fs.existsSync(path.join(out, 'TRIAL-GUIDE.html'))) {
    /* a clean build never leaves an earlier trial's guide beside its installer: it moves to Older versions, nothing is deleted */
    fs.mkdirSync(older, { recursive: true });
    fs.renameSync(path.join(out, 'TRIAL-GUIDE.html'), path.join(older, 'TRIAL-GUIDE.html'));
  }
  return outFiles;
}
