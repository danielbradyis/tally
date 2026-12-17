// Builds the Plan questions player into one page: questions.json, the engine, the trial data and the family style inlined.
// Run from tally/: node tools/player/build.mjs [out.html]   (default: tools/player/out/player.html, not tracked in Git)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const jsonSafe = s => s.replace(/<\//g, '<\\/');

const root = resolve(import.meta.dirname, '..', '..');
const rd = p => readFileSync(resolve(root, p), 'utf8');
const csv = (file, about, keep) => { const lines = rd('test-samples/datasets/' + file).trim().split('\n'); const cols = lines[0].split(','); const idx = keep ? keep.map(c => cols.indexOf(c)) : cols.map((_, i) => i); const rows = lines.slice(1).map(l => { const c = l.split(','); const o = {}; idx.forEach(i => o[cols[i]] = c[i] === undefined ? '' : c[i]); return o; }); return { about, cols: idx.map(i => cols[i]), rows }; };
const DATASETS = {
  'Mouse strain survey (Shockley1): 10 strains, both sexes, chow or high fat; blood chemistry': csv('mice-strain-diet-long.csv', '200 mice. Columns: strain, sex, diet, then body weight and nine blood measures. Try: filter strain = C57BL/6J, groups = diet, measure = cholesterol_mg_dl.'),
  'Fruit flies, transgenerational diet: age at death by sex and diets': csv('drosophila-transgenerational-diet-longevity.csv', '2,829 flies. Columns: grandparents\' diets, own diet, sex, age at death (days). Try: groups = own_diet or sex, measure = age.'),
  'Rewilded mice: blood counts by strain, place, infection, time': csv('rewilded-mice-blood-counts.csv', '232 blood counts from 80 mice at three times. Columns: Genotype, Location, Infection_Status, Block, Age and the counts. Try: groups = Location, measure = WBC_count.'),
  'People (NHANES 1999 to 2006, 5,000 sample): body, blood pressure, blood chemistry': csv('nhanes-1999-2006-sample-5000.csv', '5,000 people. Columns include sex (female 1/0), age, BMI, mean systolic pressure (MSYS), cholesterol (LBXTC), glucose (LBXGLU), smoking (SMQ020), diabetes (any_diabetes). Try: groups = any_diabetes, measure = LBXGLU; or relate BMXBMI with MSYS.', ['SEQN', 'RIDAGEYR', 'female', 'education', 'BMXBMI', 'BMXWAIST', 'MSYS', 'MDIS', 'LBXTC', 'LBDHDL', 'LBXGLU', 'LBXGH', 'LBXCRP', 'LBXHGB', 'SMQ020', 'any_diabetes', 'any_ht', 'DR1TKCAL']),
};
const css = rd('../office/design/family-style/round-4/D/base.css') + '\n' + rd('../office/design/family-style/round-4/D/style.css').replace('@import url("base.css");', '');
const player = `
html,body{height:auto;min-height:100%;overflow:auto}
.screen{position:relative;min-height:100vh;padding:24px 340px 140px 300px}
.win.secs{position:fixed;left:16px;top:16px;z-index:3}
#main{max-width:860px;margin:36px auto 0}
.rolled{display:flex !important;flex-direction:row !important;flex-wrap:wrap;gap:4px 8px;margin:0 0 22px}.rolled .chip-r{display:inline-flex;width:auto}.chip-r{display:inline-flex;gap:6px;align-items:baseline;padding:2px 10px;border-radius:999px;background:var(--o-hover);font-size:12.5px;color:var(--o-ink);font-weight:600}.chip-r i{font-style:normal;font-weight:500;color:var(--o-muted)}
.where{display:block;font-family:var(--o-mono);font-size:12px;color:var(--o-faint);letter-spacing:.04em;margin-bottom:6px}
h1{font-size:var(--fs-xl);letter-spacing:-.02em;line-height:1.12;margin:0 0 8px}h2{font-size:var(--fs-l);margin:18px 0 4px}
.lead,.help{color:var(--o-muted);max-width:62ch;margin:0 0 14px}.small{font-size:var(--fs-s);color:var(--o-muted);max-width:70ch}
.prompt{display:block;margin:10px 0}.prompt span{display:block;font-weight:600;margin-bottom:4px}.prompt input,.input.big{width:100%;max-width:640px;min-height:var(--t);padding:6px 12px;border-radius:var(--leaf-s);border:1px solid var(--o-muted);background:var(--o-deck);color:var(--o-ink);font:inherit}
.understood{margin:16px 0}.chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}.chip{padding:3px 10px;border-radius:999px;background:color-mix(in srgb,var(--o-accent) 12%,var(--o-deck));color:var(--o-accent);font-weight:600;font-size:var(--fs-s)}
.btnrow{display:flex;gap:8px;justify-content:flex-end;margin-top:24px}
.plan{font-size:var(--fs-l);line-height:1.6;max-width:62ch}.plan b{color:var(--o-accent)}.preview{max-width:70ch;line-height:1.5;padding:10px 14px;border-radius:var(--leaf);background:var(--o-hover)}
.field{display:block;margin:10px 0}.field span{display:block;font-weight:600;margin-bottom:4px}.field small{display:block;color:var(--o-muted);font-size:var(--fs-s);margin-top:4px;max-width:70ch}.field select{max-width:640px}.field .row{display:flex;gap:8px;flex-wrap:wrap}
select.input{padding:6px 10px}
.warn{color:var(--o-problem)}
.says{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-radius:var(--leaf);background:color-mix(in srgb,var(--o-accent) 7%,var(--o-surface));max-width:64ch;line-height:1.5;margin:14px 0}.says .ic{width:26px;height:26px;border-radius:8px 3px 8px 3px;background:var(--o-accent);color:var(--o-accent-ink);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex:none}
.node-s{border-top:1px solid var(--o-hair);padding:10px 0;max-width:760px}.node-k{font-family:var(--o-mono);font-size:11.5px;color:var(--o-muted);letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
.node-l{display:grid;grid-template-columns:190px 1fr;gap:10px;font-size:13.5px;color:var(--o-muted);margin:5px 0}.node-l b{color:var(--o-ink);font-weight:600}.ok{color:var(--o-done);font-style:normal}.no{color:var(--o-problem);font-style:normal}
.count{display:inline-block;min-width:18px;text-align:center;border-radius:9px;background:var(--o-hover);color:var(--o-muted);font-size:11px;padding:0 5px;margin-left:6px}
.pad{border-left:2px solid var(--o-hair);padding-left:12px}.pad-row{display:grid;grid-template-columns:190px 1fr;gap:10px;font-size:13.5px;color:var(--o-muted);padding:3px 0;border-bottom:1px dotted var(--o-hair)}.pad-row b{color:var(--o-ink);font-weight:600}
.result{font-size:var(--fs-l);line-height:1.55;max-width:64ch}.effect{max-width:64ch;line-height:1.5}.rep{max-width:70ch;line-height:1.6}
.plot{width:560px;max-width:100%;height:auto;margin:12px 0}.plot .ax{stroke:var(--o-ink);stroke-width:1.2}.plot .tick,.plot .lab{font-size:12px;fill:var(--o-muted)}.plot .lab{fill:var(--o-ink)}.plot .pt{fill:var(--o-surface);stroke:var(--o-accent);stroke-width:1.5}.plot .ci{stroke:var(--o-accent);stroke-width:2.5;stroke-linecap:round}.plot .mean{stroke:var(--o-ink);stroke-width:3;stroke-linecap:round}
.link{color:var(--o-accent);cursor:pointer;text-decoration:underline}.bars{margin:8px 0;max-width:640px}.bar-row{display:grid;grid-template-columns:230px 1fr;gap:10px;padding:6px 10px;border-radius:var(--leaf-s);font-size:13.5px;margin:3px 0}.bar-row.good{background:color-mix(in srgb,var(--o-accent) 8%,var(--o-deck))}.bar-row.grey{color:var(--o-faint)}.bar-row.grey b{color:var(--o-faint)}
.line{pointer-events:none;position:fixed;left:300px;right:0;bottom:0;height:72px;background:var(--o-surface);display:flex;justify-content:space-around;align-items:center;padding:0 40px}.line .node{position:static;width:auto}
.notes{position:fixed;right:16px;top:16px;z-index:3;width:300px;padding:10px 12px}.notes .deck-h{padding:0 0 4px;font-size:var(--fs-s)}.notes textarea{width:100%;min-height:90px;border:1px solid var(--o-hair);border-radius:var(--leaf-s);padding:8px;font:inherit;font-size:var(--fs-s);background:var(--o-surface);color:var(--o-ink);resize:vertical}.notes .row{display:flex;gap:6px;margin-top:6px}.notes .pill{font-size:var(--fs-s);min-height:26px}#notes-out{margin-top:6px;min-height:120px}
@media (max-width:900px){.screen{padding-left:24px}.win.secs{position:static;margin-bottom:12px}.line{left:0}.notes{position:static;width:auto;margin-bottom:12px}}
`;
const page0 = `<!doctype html><html lang="en-GB" data-theme="day" data-size="normal" data-program="tally"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tally: the Plan questions (player)</title>
__CSP__
<style>${css}\n${player}</style></head><body><div class="screen">
<div class="deck win secs"><div class="grip"><i></i><i></i><i></i></div><div class="brand"><i></i>Tally</div><div class="name">Plan questions, trial 1</div><div id="secs"></div><div class="deck-sep"></div><div class="sec" data-i="night">Night</div></div>
<div class="deck notes"><div class="deck-h">Note on this screen <small id="note-id"></small></div><textarea id="note" placeholder="What is wrong, missing or good here? Notes are kept in this browser until you clear them."></textarea><div class="row"><span class="pill" id="copy-notes">Copy all notes</span><span class="pill" id="clear-notes">Clear</span></div><textarea id="notes-out" hidden></textarea></div>
<div id="main"></div>
<div class="line" id="line"></div>
</div>
<script>window.QUESTIONS=${jsonSafe(rd('source/web/questions.json'))};</script>
<script>window.DATASETS=${jsonSafe(JSON.stringify(DATASETS))};</script>
<script>${rd('source/web/stats.js')}</script>
<script>${rd('tools/player/player.js')}</script>
</body></html>`;
// Only the page's own scripts and styles run: each inline one is allowed by its SHA-256 fingerprint (no 'unsafe-inline').
const hashOf = re => [...page0.matchAll(re)].map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`).join(' ');
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hashOf(/<script>([\s\S]*?)<\/script>/g)}; style-src ${hashOf(/<style>([\s\S]*?)<\/style>/g)}; img-src data:; base-uri 'none'; form-action 'none'">`;
const page = page0.replace('__CSP__', CSP);
const out = process.argv[2] || resolve(root, 'tools/player/out/player.html'); mkdirSync(resolve(out, '..'), { recursive: true }); writeFileSync(out, page);
console.log('wrote', out, Math.round(page.length / 1024), 'KB');
