// Job stats-jobs-1 (3 Dec 2026): the cases of the samplesize id. The engine's answers are saved first (samplesize-engine.json,
// by `node engine/results/test/samplesize-cases.mjs --save`), pushed, and only then is the reference written from R or the
// published formulas (samplesize-refs.json), never from the engine's code (BRIEF, Checking work 6).
export const CASES = [
  ['groups-2-d1-80', { design: 'groups', k: 2, sd: 1, difference: 1, power: 0.8 }],
  ['groups-2-sd4-diff3-90', { design: 'groups', k: 2, sd: 4, difference: 3, power: 0.9 }],
  ['groups-3-sd2-diff3-90', { design: 'groups', k: 3, sd: 2, difference: 3, power: 0.9 }],
  ['groups-4-sd1-diff1.2-80', { design: 'groups', k: 4, sd: 1, difference: 1.2, power: 0.8 }],
  ['groups-2-rank-d1-80', { design: 'groups', k: 2, sd: 1, difference: 1, power: 0.8, rank: true }],
  ['groups-3-rank-sd2-diff3-90', { design: 'groups', k: 3, sd: 2, difference: 3, power: 0.9, rank: true }],
  ['paired-2-sdd1-diff0.5-80', { design: 'paired', k: 2, sdDiff: 1, difference: 0.5, power: 0.8 }],
  ['paired-3-sdd2-diff1.5-90', { design: 'paired', k: 3, sdDiff: 2, difference: 1.5, power: 0.9 }],
  ['paired-2-rank-sdd1-diff0.5-80', { design: 'paired', k: 2, sdDiff: 1, difference: 0.5, power: 0.8, rank: true }],
  ['holders-2-m4-icc0.2-d1-80', { design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 0.2, power: 0.8 }],
  ['holders-3-m5-icc0.1-sd2-diff2-90', { design: 'holders', k: 3, sd: 2, difference: 2, m: 5, icc: 0.1, power: 0.9 }],
  ['holders-2-m1-icc0-d1-80', { design: 'holders', k: 2, sd: 1, difference: 1, m: 1, icc: 0, power: 0.8 }],
  ['one-sd1-diff0.5-80', { design: 'one', sd: 1, difference: 0.5, power: 0.8 }],
  ['one-sd3-diff2-90', { design: 'one', sd: 3, difference: 2, power: 0.9 }],
  ['prop-2-0.2-0.5-80', { design: 'proportions', k: 2, p1: 0.2, p2: 0.5, power: 0.8 }],
  ['prop-2-0.1-0.3-90', { design: 'proportions', k: 2, p1: 0.1, p2: 0.3, power: 0.9 }],
  ['prop-3-0.3-0.6-80', { design: 'proportions', k: 3, p1: 0.3, p2: 0.6, power: 0.8 }],
  ['surv-0.3-0.6-80', { design: 'survival', k: 2, controlDead: 0.3, treatedDead: 0.6, power: 0.8 }],
  ['surv-0.5-0.25-90', { design: 'survival', k: 2, controlDead: 0.5, treatedDead: 0.25, power: 0.9 }],
  ['cor-0.5-80', { design: 'correlation', r: 0.5, power: 0.8 }],
  ['cor-0.3-90', { design: 'correlation', r: 0.3, power: 0.9 }],
];
export const KEEP = r => r.ok ? { perGroup: r.perGroup, total: r.total, totalSubjects: r.totalSubjects, ...(r.events !== undefined ? { events: r.events } : {}),
  ...(r.curve ? { curve: r.curve.map(p => [p.n, p.detectable]) } : {}) } : { reason: r.reason };

if (process.argv.includes('--save')) {
  const { load } = await import('../index.mjs'), { writeFileSync } = await import('node:fs');
  const A = await load(), out = {};
  for (const [name, plan] of CASES) out[name] = KEEP(await A.samplesize(plan));
  writeFileSync(new URL('./samplesize-engine.json', import.meta.url), JSON.stringify({ note: 'Engine answers, saved before any reference (job stats-jobs-1, 3 Dec 2026).', cases: out }, null, 1) + '\n');
  console.log('saved', Object.keys(out).length);
}
