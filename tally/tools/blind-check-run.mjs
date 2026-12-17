// Runs the blind-check fixture through the live chooser (tools/session-tester/choice.js, TrialChoice.choose) and writes or checks
// the snapshot. Used by tests/blind-check.test.mjs; the snapshot is rewritten only by hand:  node tools/blind-check-run.mjs --write
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const TALLY = path.join(import.meta.dirname, '..');
const DIR = path.join(TALLY, 'docs', 'jobs', 'external-check-2026-12-04');
const { load } = await import(pathToFileURL(path.join(TALLY, 'tools', 'session-tester', 'test', 'load.mjs')).href);
const { C } = load();

const parse = (txt) => { const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; r.push(c); c = ''; if (r.length > 1 || r[0] !== '') rows.push(r); r = []; } else c += ch; }
  if (c !== '' || r.length) { r.push(c); rows.push(r); }
  const h = rows.shift(); return rows.map((x) => Object.fromEntries(h.map((k, i) => [k, x[i] ?? ''])));
};
const quote = (s) => /[",\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s);

export const fixture = () => JSON.parse(fs.readFileSync(path.join(DIR, 'BLIND-CHECK-FIXTURE.json'), 'utf8'));
export const taskA = () => Object.fromEntries(parse(fs.readFileSync(path.join(DIR, 'task_a.csv'), 'utf8')).map((r) => [r.case_id, r]));
export const novemberAnswers = () => Object.fromEntries(parse(fs.readFileSync(path.join(DIR, 'TALLY-ANSWERS.csv'), 'utf8')).map((r) => [r.case_id, r.tally_analysis]));

// the COMPARISON.md classes (4 Dec 2026), copied from its lines 9 to 13; every id not listed there is "agree or minor form" (COMPARISON.md does not separate the two)
const SER1 = 'C053 C054 C055 C077'.split(' '), SER2 = 'C065 C070 C072 C073 C090 C096 C099 C115 C116 C119 C121 C130 C131 C132 C133 C176'.split(' '), REF = 'C064 C094 C097'.split(' ');
const DIFF = 'C043 C045 C046 C074 C081 C091 C117 C129 C161 C175 C177 C197 S03 S07 S10 S14 S17 S27'.split(' ');
export const comparisonClass = (id) => SER1.includes(id) ? 'serious-1 (out of scope)' : SER2.includes(id) ? 'serious-2 (confounded, flagged test)' : REF.includes(id) ? 'already refused' : DIFF.includes(id) ? 'differ, defensible' : 'agree or minor';

export function live(entry) {
  const ch = C.choose(JSON.parse(JSON.stringify(entry.facts)));
  const refused = !ch.id;
  return { chosen: refused ? 'REFUSED' : ch.id, label: String(ch.label || '').replace(/\s+/g, ' '), refused, why: refused ? String(ch.unsupported || (ch.blockers && ch.blockers.reason) || '').slice(0, 120) : '' };
}

// task_a's answer against today's live answer; a family keyword per chooser id (the same family counts as agreement)
const FAM = { welch: /t-test|t test/i, student: /t-test|t test/i, logwelch: /log/i, mannwhitney: /mann|wilcoxon rank|rank-sum/i, pairedt: /paired/i, logpairedt: /paired/i, wilcoxon: /wilcoxon/i,
  welchanova: /anova/i, anova: /anova/i, logwelchanova: /anova/i, kruskal: /kruskal/i, rmanova: /repeated|mixed|anova/i, logrmanova: /repeated|mixed|anova/i, friedman: /friedman/i,
  pearson: /pearson|correlation|regression/i, spearman: /spearman/i, onesample: /one-sample|one sample/i, logonesample: /one-sample|one sample/i, wilcoxon1: /wilcoxon|signed/i,
  twoway: /two-way|factorial|anova|linear model/i, logtwoway: /two-way|factorial|anova|linear model/i, mixedanova: /mixed|repeated/i,
  additive: /additive|block|blocking|stratified|linear mixed model|lmm|randomiz.*both|paired t-test|each lot split|each.*in.*both|both treatments/i,
  xover: /crossover/i, logxover: /crossover/i, xoverrank: /crossover/i, mainlandgart: /crossover/i, crossover3: /crossover|repeated|mixed/i,
  nbreg: /negative binomial|poisson/i,
  kaplanmeier: /kaplan|log-rank/i, blandaltman: /bland/i, kappa: /kappa/i, wkappa: /kappa/i,
  fisher: /fisher|chi|proportion|exact|logistic/i, chisq: /chi|fisher|logistic/i, mcnemar: /mcnemar/i, cochranq: /cochran/i, binomial: /binomial/i, chisqgof: /goodness|chi/i, ancova: /covariance|ancova/i, fourpl: /logistic|four|4pl|dose/i };
const NOVALID = /^\s*(no valid|no analysis|no test|cannot be decided|cannot be tested|cannot finalize|cannot proceed|not estimable)/i;
const MINOR = {
  C015: 'minor: cluster-level Welch t-test on class means (C38), task_a uses LMM with class random intercept (both valid)',
  C019: 'minor: Tally compares ordered doses as groups with B2 caution, task_a uses Cochran-Armitage trend test',
  C043: 'minor: Tally uses Fisher exact on observed 2x2 counts with confounding caveat, task_a uses modified Poisson/logistic (COMPARISON.md: differ, defensible)',
  C050: 'minor: a count; Tally ranks it (stated in its caution), task_a uses a negative binomial model',
  C054: 'known out-of-scope (COMPARISON.md serious-1): split-plot design (diet per cage, drug per mouse); Tally runs two-way on cage summaries',
  C067: 'minor: cluster-level Welch t-test on litter means (C38), task_a uses LMM with litter random intercept (both valid)',
  C184: 'minor: a count; Tally ranks it (stated in its caution), task_a uses a negative binomial model',
  S03: 'minor: Tally logs a value above zero, task_a stays raw (COMPARISON.md: differ, defensible)',
};
export function relation(entry, lv, ta) {
  const a = ta ? ta.analysis : '';
  if (MINOR[entry.id] && !lv.refused) return 'differs minor';
  if (lv.refused) return NOVALID.test(a) ? 'agree (both give no test)' : 'serious (live refuses, task_a gives a test)';
  if (NOVALID.test(a)) return 'serious (live gives a test, task_a says no valid test)';
  const re = FAM[lv.chosen];
  return re && re.test(a) ? 'agree' : 'differs (check by hand)';
}

export function rows() {
  const ta = taskA(), nov = novemberAnswers();
  return fixture().map((e) => {
    if (!e.facts) return { id: e.id, kind: e.kind, encoded: false, why: e.notEncoded };
    const lv = live(e);
    return { id: e.id, kind: e.kind, encoded: true, chosen: lv.chosen, label: lv.label, task_a: ta[e.id] ? ta[e.id].analysis : '', november: nov[e.id] || '', comparison: comparisonClass(e.id), relation: relation(e, lv, ta[e.id]), why: lv.why };
  });
}
const COLS = ['id', 'kind', 'chosen', 'task_a', 'november', 'comparison', 'relation', 'known_difference'];
export function snapshotText(rs, known = {}) {
  return COLS.join(',') + '\n' + rs.filter((r) => r.encoded).map((r) => COLS.map((c) => quote(c === 'known_difference' ? (known[r.id] || '') : r[c])).join(',')).join('\n') + '\n';
}
export const snapshotPath = path.join(DIR, 'BLIND-CHECK-SNAPSHOT.csv');
export const readSnapshot = () => parse(fs.readFileSync(snapshotPath, 'utf8'));
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rs = rows();
  if (process.argv.includes('--write')) {
    const old = fs.existsSync(snapshotPath) ? Object.fromEntries(readSnapshot().map((r) => [r.id, r.known_difference])) : {};
    const known = Object.fromEntries(rs.filter((r) => r.encoded && /^serious/.test(r.relation)).map((r) => [r.id, old[r.id] || 'known difference']));
    fs.writeFileSync(snapshotPath, snapshotText(rs, known)); console.log('wrote', rs.filter((r) => r.encoded).length, 'rows');
  } else for (const r of rs) if (r.encoded && r.relation !== 'agree' && r.relation !== 'agree (both give no test)') console.log(r.id, '|', r.chosen, '|', r.relation, '|', r.task_a.slice(0, 70));
}
