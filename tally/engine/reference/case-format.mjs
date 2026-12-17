// The reference-case format (ROAD row 7): one JSON file per statistic that says which numbers an outside tool gave for
// which data, how close Tally must come, and which test holds the check. README.md beside this file describes it.
// check(file) returns a list of problems in plain words; an empty list means the file is sound.
export const FORMAT = 'tally-reference-cases/1';
export const KINDS = ['R', 'SciPy', 'Python', 'NIST', 'published', 'other software', 'independent code'];
export const OBTAIN = ['test-run', 'engine-call'];

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim() !== '';
const relPath = v => text(v) && !v.startsWith('/') && !v.includes('\\') && !v.split('/').includes('..');
const ID = /^\d+\.\d+$/;

export function checkTolerance(t, where, out = []) {
  if (!isObj(t)) { out.push(`${where}: tolerance is missing`); return out; }
  const keys = Object.keys(t), known = ['rel', 'abs', 'relFloor', 'asTested', 'statedIn'];
  for (const k of keys) if (!known.includes(k)) out.push(`${where}: tolerance has an unknown part "${k}"`);
  const nums = ['rel', 'abs', 'asTested'].filter(k => k in t);
  if ('relFloor' in t && (typeof t.relFloor !== 'number' || !Number.isFinite(t.relFloor) || !(t.relFloor >= 0) || !('rel' in t))) out.push(`${where}: tolerance relFloor must be a number of 0 or more beside rel`);
  for (const k of nums) if (typeof t[k] !== 'number' || !Number.isFinite(t[k]) || t[k] < 0) out.push(`${where}: tolerance ${k} must be a number of 0 or more`);
  if ('statedIn' in t && !text(t.statedIn)) out.push(`${where}: tolerance statedIn must say where the test sets it`);
  if (!nums.length && !('statedIn' in t)) out.push(`${where}: tolerance needs rel, abs, asTested or statedIn`);
  return out;
}

// inside the tolerance? allowed difference = abs + rel x the size of the expected value, the size counted as at least
// relFloor when that is given (a helper written "rel * Math.max(1, |expected|)" has relFloor 1). A tolerance with only
// asTested or statedIn cannot be judged here: null.
export function within(obtained, expected, t) {
  if (typeof obtained !== 'number' || !Number.isFinite(obtained)) return false;
  if (!t || (!('rel' in t) && !('abs' in t))) return null;
  return Math.abs(obtained - expected) <= (t.abs || 0) + (t.rel || 0) * Math.max(Math.abs(expected), t.relFloor || 0);
}

export function check(file, options = {}) {
  const out = [];
  if (!isObj(file)) return ['the file is not a JSON object'];
  if (file.format !== FORMAT) out.push(`format must be "${FORMAT}"`);
  const s = file.statistic;
  if (!isObj(s)) out.push('statistic is missing');
  else {
    if (typeof s.id !== 'string' || !ID.test(s.id)) out.push('statistic.id must be the id of STATS-LIST.md, such as "2.1"');
    else if (options.knownIds && !options.knownIds.has(s.id)) out.push(`statistic.id ${s.id} is not in STATS-LIST.md`);
    if (!text(s.name)) out.push('statistic.name is missing');
  }
  if (!Array.isArray(file.cases)) { out.push('cases must be a list'); return out; }
  const seen = new Set();
  file.cases.forEach((c, i) => {
    const w = `case ${i + 1}` + (isObj(c) && text(c.id) ? ` (${c.id})` : '');
    if (!isObj(c)) { out.push(`${w}: not an object`); return; }
    if (!text(c.id)) out.push(`${w}: id is missing`); else if (seen.has(c.id)) out.push(`${w}: id is used twice`); else seen.add(c.id);
    if (!text(c.method)) out.push(`${w}: method is missing`);
    if (c.data === undefined || c.data === null) out.push(`${w}: data is missing`);
    else if (isObj(c.data) && 'storedIn' in c.data && (!relPath(c.data.storedIn) || typeof c.data.at !== 'string')) out.push(`${w}: data.storedIn must be a path inside tally/ with an "at" pointer`);
    const r = c.reference;
    if (!isObj(r)) out.push(`${w}: reference is missing`);
    else {
      if (!KINDS.includes(r.kind)) out.push(`${w}: reference.kind must be one of ${KINDS.join(', ')}`);
      if (!text(r.tool)) out.push(`${w}: reference.tool is missing`);
      if (!text(r.version)) out.push(`${w}: reference.version is missing (write "not recorded" if the source does not say)`);
      if (!text(r.call)) out.push(`${w}: reference.call is missing (write "not recorded" if the source does not say)`);
      if ('storedIn' in r && !relPath(r.storedIn)) out.push(`${w}: reference.storedIn must be a path inside tally/`);
    }
    if (!Array.isArray(c.expected) || !c.expected.length) out.push(`${w}: expected must list at least one value`);
    else {
      const names = new Set();
      c.expected.forEach((e, j) => {
        const we = `${w}, expected ${j + 1}`;
        if (!isObj(e)) { out.push(`${we}: not an object`); return; }
        if (!text(e.name)) out.push(`${we}: name is missing`); else if (names.has(e.name)) out.push(`${we}: name "${e.name}" is used twice`); else names.add(e.name);
        if (typeof e.value !== 'number' || !Number.isFinite(e.value)) out.push(`${we}: value must be a finite number`);
        checkTolerance(e.tolerance, we, out);
      });
    }
    const t = c.test;
    if (!isObj(t) || !relPath(t.file)) out.push(`${w}: test.file must be the path of the test inside tally/`);
    else if ('line' in t && !(Number.isInteger(t.line) && t.line > 0)) out.push(`${w}: test.line must be a line number`);
    const o = c.obtain;
    if (!isObj(o) || !OBTAIN.includes(o.by)) out.push(`${w}: obtain.by must be one of ${OBTAIN.join(', ')}`);
    else if (o.by === 'engine-call') {
      if (!relPath(o.module) || !/^engine\/.+\.mjs$/.test(o.module)) out.push(`${w}: obtain.module must be an engine/...mjs path (only Tally's own engine may be run)`);
      if (!text(o.fn)) out.push(`${w}: obtain.fn is missing`);
      if (!Array.isArray(o.args)) out.push(`${w}: obtain.args must be a list`);
      if (!isObj(o.read)) out.push(`${w}: obtain.read must give, for each expected name, where the value is in the result`);
      else if (Array.isArray(c.expected)) for (const e of c.expected) if (isObj(e) && text(e.name) && !text(o.read[e.name])) out.push(`${w}: obtain.read has no entry for "${e.name}"`);
    }
  });
  return out;
}
