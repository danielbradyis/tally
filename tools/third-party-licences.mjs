// Third-party licence notices for Gloss and Tally (block O18, 2026-10-23; the audit's "Gap": the Rust crates
// inside each program were credited nowhere, and MIT and Apache-2.0 require their notices).
//
//   node tools/third-party-licences.mjs            all three programs
//   node tools/third-party-licences.mjs ori        one program
//   node tools/third-party-licences.mjs tally --out <folder>   write both files into <folder> instead (the tests use it)
//
// For each program it
//  - rewrites the "Rust crates" section of <program>/THIRD_PARTY_LICENSES.md (between the two marker lines; the
//    rest of the file, written by hand, is kept): every crate from `cargo metadata --locked` (all platforms), with
//    version, licence and source;
//  - writes <program>/THIRD_PARTY_NOTICES.txt (git-ignored; release builds ship it): each crate's own licence and
//    notice files, as the crate publishes them, unchanged.
// Needs Rust (cargo) and the crates in cargo's cache (any earlier build or `cargo fetch`). Run offline where the crates are cached; cargo metadata may fetch crate data otherwise.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const PROGRAMS = { gloss: 'Gloss', tally: 'Tally' };
const START = '<!-- rust-crates:start (made by tools/third-party-licences.mjs; do not edit by hand) -->';
const END = '<!-- rust-crates:end -->';
/* the parts inside each page that are not npm packages (Gloss's are listed by hand in its own file) */
const HEADERS = { question 0.2) |
| seqfold (secondary-structure energies, ported to JavaScript) | MIT, Lattice Automation | Credited in the page |
| crisprScore tables (Doench and others) | MIT, Genentech | Credited in the page |
| REBASE enzyme data (via Biopython) | No formal licence; REBASE's maintainer allows free use with credit | Credited in the page |
| NCBI genetic codes 1 to 33 | Public domain (US government work) | |

## Beside the page (\`third_party/\`, loaded when a vector PDF is first made)
| Library | Version | Licence | Notes |
|---|---|---|---|
| jsPDF (\`jspdf\`) | 4.2.1 | MIT | Writes the PDF; its bundle contains fflate (MIT), fast-png (MIT) and Babel's runtime helpers (MIT). Licence: \`third_party/jsPDF-LICENSE.txt\` |
| svg2pdf.js | 2.8.1 | MIT | Draws the map's SVG into it; its bundle contains cssesc, font-family-papandreou, specificity and svgpath (all MIT). Licence: \`third_party/svg2pdf-LICENSE.txt\` |
`,
  tally: `# Tally: third-party licences

Tally itself is MIT licensed, Copyright (c) 2026 Daniel Brady (\`LICENSE\` at the project root).

## Inside the page (\`Tally.html\`)
| Part | Licence | Notes |
|---|---|---|
| Shapiro-Wilk coefficients (Royston, algorithm AS R94), transcribed from SciPy (\`scipy/stats/_ansari_swilk_statistics.pyx\`) | BSD-3-Clause, SciPy developers | Notice in tally/THIRD_PARTY_LICENSES.md, shown in About |

No npm package is shipped inside Tally.
`,
};

const args = process.argv.slice(2), at = args.indexOf('--out');
const outDir = at >= 0 ? path.resolve(args.splice(at, 2)[1] || '.') : null;
if (outDir) fs.mkdirSync(outDir, { recursive: true });
const only = args[0];
for (const [id, name] of Object.entries(PROGRAMS)) {
  if (only && only !== id) continue;
  const manifest = path.join(root, id, 'src-tauri', 'Cargo.toml');
  const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--manifest-path', manifest], { maxBuffer: 256 * 2 ** 20 }).toString());
  const crates = meta.packages.filter(p => p.source).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const cell = s => String(s || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  const table = ['| Crate | Version | Licence | Source |', '|---|---|---|---|',
    ...crates.map(p => `| ${cell(p.name)} | ${cell(p.version)} | ${cell(p.license || 'see its licence file')} | ${cell(p.repository || 'crates.io')} |`)].join('\n');
  const section = `${START}\n## Rust crates inside the desktop program\n\n${crates.length} crates from \`cargo metadata --locked\` (every platform: Windows, macOS and Linux). Where a crate offers a choice of licences ("A OR B"), ${name} uses it under a permissive one on the allowed list (\`deny.toml\`). Their licence and notice files, unchanged, are in \`THIRD_PARTY_NOTICES.txt\` beside the program.\n\n${table}\n${END}`;
  const file = path.join(root, id, 'THIRD_PARTY_LICENSES.md');
  let md = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : (HEADERS[id] || `# ${name}: third-party licences\n`);
  md = md.includes(START) ? md.slice(0, md.indexOf(START)) + section + md.slice(md.indexOf(END) + END.length) : md.trimEnd() + '\n\n' + section + '\n';
  fs.writeFileSync(outDir ? path.join(outDir, 'THIRD_PARTY_LICENSES.md') : file, md);
  /* the notices: each crate's own licence, copying and notice files */
  const parts = [`${name}: notices of the Rust crates inside the desktop program, as each crate publishes them.\nMade by tools/third-party-licences.mjs from cargo metadata.\n`];
  let missing = 0;
  const noFile = new Set();
  for (const p of crates) {
    const dir = path.dirname(p.manifest_path);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice|unlicense)/i.test(f) && fs.statSync(path.join(dir, f)).isFile()) : [];
    if (!files.length) { missing++; for (const l of String(p.license || '').split(/\s+(?:OR|AND)\s+|\//)) noFile.add(l.replace(/[()]/g, '').trim()); }
    parts.push('='.repeat(78) + `\n${p.name} ${p.version} (${p.license || 'licence file'})\n` + (p.repository ? p.repository + '\n' : '') + '='.repeat(78) + '\n'
      + (files.length ? files.map(f => `--- ${f} ---\n` + fs.readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n')
        : `(no licence file in the published crate; licence: ${p.license}; authors: ${(p.authors || []).join(', ') || 'the ' + p.name + ' developers'}; the standard text of each licence is at the end of this file)`) + '\n');
  }
  /* the standard text of each licence a crate names without publishing its file, taken from a crate that does publish
     it, so every licence named above is given in full (r4b of pipeline/gloss-release, 2026-10-28) */
  const textOf = { 'MIT': /^licen[cs]e-mit/i, 'Apache-2.0': /^licen[cs]e-apache/i };
  for (const [lic, re] of Object.entries(textOf)) {
    if (!noFile.has(lic)) continue;
    const from = crates.find(p => { const dir = path.dirname(p.manifest_path); return fs.existsSync(dir) && fs.readdirSync(dir).some(f => re.test(f)); });
    if (!from) continue;
    const dir = path.dirname(from.manifest_path), f = fs.readdirSync(dir).find(x => re.test(x));
    parts.push('='.repeat(78) + `\nThe standard text of ${lic} (as published by ${from.name} ${from.version}; for the crates above that name ${lic} without a file, read their own names in place of its copyright line)\n` + '='.repeat(78) + '\n' + fs.readFileSync(path.join(dir, f), 'utf8').trim() + '\n');
  }
  /* the npm packages bundled into the page, each with its own licence and notice files, from the installed packages
     (npm ls: the production tree only), so no text is retyped by hand (r4b: About carried some in full, not all) */
  const web = path.join(root, id, 'source', 'web');
  if (fs.existsSync(path.join(web, 'package.json')) && fs.existsSync(path.join(web, 'node_modules'))) {
    const tree = JSON.parse(execFileSync('npm', ['ls', '--omit=dev', '--all', '--json', '--long'], { cwd: web, maxBuffer: 64 * 2 ** 20, shell: process.platform === 'win32' }).toString());
    const seen = new Map();
    const walk = deps => { for (const [n, d] of Object.entries(deps || {})) { if (d.path && !seen.has(n + '@' + d.version)) seen.set(n + '@' + d.version, d); walk(d.dependencies); } };
    walk(tree.dependencies);
    parts.push('#'.repeat(78) + `\n${name}: notices of the npm packages inside the page, as each package publishes them (npm ls --omit=dev).\n` + '#'.repeat(78) + '\n');
    for (const [key, d] of [...seen].sort(([a], [b]) => a.localeCompare(b))) {
      const files = fs.readdirSync(d.path).filter(f => /^(licen[cs]e|copying|notice)/i.test(f) && fs.statSync(path.join(d.path, f)).isFile());
      parts.push('='.repeat(78) + `\n${key} (${d.license || 'licence file'})\n` + '='.repeat(78) + '\n'
        + (files.length ? files.map(f => `--- ${f} ---\n` + fs.readFileSync(path.join(d.path, f), 'utf8').trim()).join('\n\n') : `(no licence file in the published package; licence: ${d.license})`) + '\n');
    }
    console.log(`${name}: ${seen.size} npm packages added to THIRD_PARTY_NOTICES.txt`);
  }
  /* licence files kept beside bundled code in <program>/third_party/ (bundled third-party libraries)
     JetBrains Mono), copied unchanged (licence audit of 2026-11-12, finding 2) */
  const tp = path.join(root, id, 'third_party');
  if (fs.existsSync(tp)) {
    const lic = fs.readdirSync(tp).filter(f => /(licen[cs]e|ofl|notice).*\.txt$/i.test(f)).sort();
    if (lic.length) parts.push('#'.repeat(78) + `\n${name}: notices of the code and fonts in third_party/, as each project publishes them.\n` + '#'.repeat(78) + '\n');
    for (const f of lic) parts.push('='.repeat(78) + `\n${f}\n` + '='.repeat(78) + '\n' + fs.readFileSync(path.join(tp, f), 'utf8').trim() + '\n');
  }
  /* any other licence text the program's THIRD_PARTY_LICENSES.md names as "Full text: `<path>`" (Tally's figure fonts,
     source/web/figures/fonts/: About says the notices hold every licence text in full; polish job, 3 Dec 2026) */
  const listed = fs.readFileSync(file, 'utf8'), shown = new Set(fs.existsSync(tp) ? fs.readdirSync(tp).map(f => path.join(tp, f)) : []);
  const more = [...new Set([...listed.matchAll(/Full text: `([^`]+)`/g)].map(m => path.join(root, id, m[1])))].filter(f => !shown.has(f));
  for (const f of more) {
    if (path.relative(path.join(root, id), f).startsWith('..')) throw new Error(`${name}: THIRD_PARTY_LICENSES.md names ${f}, outside the program folder`);
    if (!fs.existsSync(f)) throw new Error(`${name}: THIRD_PARTY_LICENSES.md names ${path.relative(root, f)}, which does not exist`);
    parts.push('='.repeat(78) + `\n${path.relative(path.join(root, id), f).split(path.sep).join('/')}\n` + '='.repeat(78) + '\n' + fs.readFileSync(f, 'utf8').trim() + '\n');
  }
  fs.writeFileSync(path.join(outDir || path.join(root, id), 'THIRD_PARTY_NOTICES.txt'), parts.join('\n'));
  console.log(`${name}: ${crates.length} crates listed in THIRD_PARTY_LICENSES.md; THIRD_PARTY_NOTICES.txt written (${missing} crates publish no licence file; their licence is named instead)`);
}
