// Per-test reports: the parts that only read and decide (no files, no processes), so tests can run them directly.
// tools/make-test-reports.mjs does the running and writing.
import { FORMAT, within } from '../../engine/reference/case-format.mjs';

// ---- STATS-LIST.md -------------------------------------------------------------------------------------------------
export function parseStatsList(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = /^\| (\d+\.\d+) \| (.*?) \| (done|partly|not done|not checked) \| ?(.*?) ?\|(?: ?[^|]*\|)?\s*$/.exec(line);
    if (m) rows.push({ id: m[1], name: m[2].trim(), state: m[3], proof: m[4].trim() });
  }
  return rows;
}

// the test files a row names; a bare name ("genorm.test.mjs", "test/omegah.test.mjs") is found among all test files
export function proofFiles(proof, allTestFiles) {
  const names = [...new Set(proof.match(/[A-Za-z0-9_/.-]*\.test\.(?:mjs|cjs|js)/g) || [])];
  const found = [], notFound = [], later = [];
  for (const n of names) {
    if (allTestFiles.includes(n)) { found.push(n); continue; }
    const hits = allTestFiles.filter(f => f.endsWith('/' + n));
    if (hits.length === 1) found.push(hits[0]); else later.push({ n, hits });
  }
  // a name several files have: the one in a folder this row already names, when that settles it
  for (const { n, hits } of later) {
    const dirs = new Set(found.map(f => f.slice(0, f.lastIndexOf('/')))), near = hits.filter(f => dirs.has(f.slice(0, f.lastIndexOf('/'))));
    if (near.length === 1) found.push(near[0]); else notFound.push(hits.length ? `${n} (${hits.length} files have this name)` : n);
  }
  return { found: [...new Set(found)], notFound };
}

// ---- numbers -------------------------------------------------------------------------------------------------------
// a number that can identify a stored reference value: not whole, five or more significant digits
export function distinctive(v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || Number.isInteger(v)) return false;
  const digits = String(Math.abs(v)).replace(/e.*$/, '').replace('.', '').replace(/^0+/, '');
  return digits.length >= 5;
}
const isObj = v => v !== null && typeof v === 'object';
export function leaves(v, path = [], out = []) {
  if (typeof v === 'number') out.push({ path, value: v });
  else if (isObj(v)) for (const k of Object.keys(v)) leaves(v[k], [...path, k], out);
  return out;
}
const hasNumber = v => typeof v === 'number' || (isObj(v) && leaves(v).length > 0);
// plain lookup first (a key may itself hold dots, as in "ci.0"), then dotted steps
function find(o, path) {
  let v = o;
  for (const s of path) {
    if (!isObj(v)) return undefined;
    if (s in v) { v = v[s]; continue; }
    for (const part of String(s).split('.')) { if (!isObj(v)) return undefined; v = v[part]; }
  }
  return v;
}

// ---- one recorded helper call -> the numbers it compared ---------------------------------------------------------------
const WANT = /^(want|ref|refs|expect|expected|exp|target|truth|b|e|w|r|theirs|reference)$/i;
const GOT = /^(got|a|out|actual|value|v|x|g|obs|have|mine|ours|res|result)$/i;
const LABEL = /^(what|label|id|name|msg|k|key|field|title|why|tag)$/i;
const TOL = /^(tol|rel|abs|t|eps|floor|tolerance|reltol|abstol|atol|rtol|d|delta|within|digits)$/i;

// How a helper applies its tolerance, read from its body. With D = |got - want| and A = |want|, the ways read are:
//   D <= t                                   { abs: t }
//   D <= [a +] r * A                         { rel: r [, abs: a] }
//   D <= [a +] r * Math.max(A, f)            { rel: r, relFloor: f [, abs: a] }
//   D <= r * (f + A)                         { rel: r, abs: r * f }
//   D / A <= r,  D / Math.max(A, f) <= r     { rel: r [, relFloor: f] }
//   ... || D <= t2                           allowed = the larger of the two: { rel: r, relFloor: t2 / r }
//   want === 0 ? |got| : D / A, then <= r    { rel: r }, and { abs: r } where the expected value is 0
//   t.abs + t.rel * A                        { rel, abs } from the object
// D or the ratio may first be given a name (const d = ..., e = ...). A helper that only returns D or the ratio is
// marked returns: the limit then comes from the comparison at the place of the call. Each part is a parameter, a field
// of a pattern parameter or a number. Any other body gives null: the tolerance is then only "as tested".
export function toleranceForm(body, params, env = {}) {
  if (!body) return null;
  const names = params.map(p => p.name), consts = env.consts || {}, local = {};
  const ID = '[A-Za-z_$][\\w$]*', ACC = `${ID}(?:\\??\\.${ID}|\\[[\\w$]+\\])*`, NUM = '\\d*\\.?\\d+(?:e[-+]?\\d+)?', V = `(?:${ID}|${NUM})`, END = '(?![\\w.*/(\\[])';
  const D = `Math\\.abs\\((${ACC})-(${ACC})\\)`, A = `(?:Math\\.abs\\(${ACC}\\))`;
  const maxf = t => `Math\\.max\\((?:${A},(?<f${t}a>${V})|(?<f${t}b>${V}),${A})\\)`;
  const part = t => {
    if (t === undefined) return undefined;
    if (/^[\d.]/.test(t)) return { n: Number(t) };
    if (names.includes(t)) { const p = params[names.indexOf(t)]; return p.pattern ? null : { p: names.indexOf(t) }; }
    for (const [i, p] of params.entries()) if (p.pattern && p.fields && t in p.fields) return { p: i, field: t, def: p.fields[t] };
    if (typeof local[t] === 'number') return { n: local[t] };
    if (typeof consts[t] === 'number') return { n: consts[t] };
    return null;
  };
  const b = String(body).replace(/\s+/g, '');
  // names given inside the helper: a number chosen by a condition (the smaller one is used, so the judgement here is
  // never looser than the test's), D, the ratio, the scale
  const alias = { diff: [], ratio: [], scale: [] };
  for (const st of String(body).matchAll(/\b(?:const|let)\s+([^;]+);/g)) {
    let depth = 0, from = 0; const text = st[1], parts = [];
    for (let i = 0; i < text.length; i++) { const c = text[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) { parts.push(text.slice(from, i)); from = i + 1; } }
    parts.push(text.slice(from));
    for (const d of parts) {
      const m = /^\s*([A-Za-z_$][\w$]*)\s*=\s*([\s\S]+)$/.exec(d); if (!m) continue;
      const e = m[2].replace(/\/\/.*$/gm, '').replace(/\s+/g, ''); let x;
      if ((x = new RegExp(`\\?(${NUM}):(${NUM})$`).exec(e))) { local[m[1]] = Math.min(Number(x[1]), Number(x[2])); continue; }
      if (new RegExp(`^${NUM}$`).test(e)) { local[m[1]] = Number(e); continue; }
      const abses = (e.match(/Math\.abs\(/g) || []).length;
      if (new RegExp(`^${D}$`).test(e)) alias.diff.push(m[1]);
      else if ((x = new RegExp(`^(?:${ACC}===0|${A}<${NUM})\\?Math\\.abs\\(${ACC}\\):${D}\\/${A}$`).exec(e))) alias.ratio.push({ name: m[1], zeroAbs: true });
      else if ((x = new RegExp(`${D}\\/${maxf('')}`).exec(e)) && abses === 2) alias.ratio.push({ name: m[1], floor: part(x.groups.fa ?? x.groups.fb) });
      else if ((x = new RegExp(`${D}\\/${A}(?![\\w.])`).exec(e)) && abses === 2) alias.ratio.push({ name: m[1] });
      else if ((x = new RegExp(`^${maxf('')}$`).exec(e))) alias.scale.push({ name: m[1], floor: part(x.groups.fa ?? x.groups.fb) });
    }
  }
  // the two numbers compared must be the helper's own arguments (or their elements), not values worked out from them:
  // a helper that scales or sorts first compares something else than the pair it was given
  const okNames = new Set(names);
  for (let pass = 0; pass < 2; pass++) {
    for (const m of b.matchAll(/(?:const|let|,)([A-Za-z_$][\w$]*)=(?:flat\(([A-Za-z_$][\w$]*)\)|\[([A-Za-z_$][\w$]*)\]\.flat\([^)]*\)|([A-Za-z_$][\w$]*)\.flat\([^)]*\))/g)) if (okNames.has(m[2] || m[3] || m[4])) okNames.add(m[1]);
    for (const m of b.matchAll(/([A-Za-z_$][\w$]*)\.(?:forEach|every|map|filter)\(\(?([A-Za-z_$][\w$]*)/g)) if (okNames.has(m[1])) okNames.add(m[2]);
    for (const m of b.matchAll(/([A-Za-z_$][\w$]*)\.reduce\(\([A-Za-z_$][\w$]*,([A-Za-z_$][\w$]*)/g)) if (okNames.has(m[1])) okNames.add(m[2]);
    for (const m of b.matchAll(/Object\.entries\(([A-Za-z_$][\w$]*)\)\.(?:forEach|every|map|filter)\(\(\[[A-Za-z_$][\w$]*,([A-Za-z_$][\w$]*)\]/g)) if (okNames.has(m[1])) okNames.add(m[2]);
    for (const m of b.matchAll(/for\(const\[[A-Za-z_$][\w$]*,([A-Za-z_$][\w$]*)\]ofObject\.entries\(([A-Za-z_$][\w$]*)\)\)/g)) if (okNames.has(m[2])) okNames.add(m[1]);
  }
  const base = x => /^[A-Za-z_$][\w$]*/.exec(x)[0];
  const first = new RegExp(D).exec(b);
  if (!first) return null;
  if (!(okNames.has(base(first[1])) && okNames.has(base(first[2])))) {
    // one side may be a value looked up inside the helper (const got = get(out, k)): accepted when the other side is an argument or its element
    const looked = (okNames.has(base(first[1])) || okNames.has(base(first[2]))) && new RegExp(`(?:const|let|,)(?:${base(first[1])}|${base(first[2])})=get\\(`).test(b);
    if (!looked) return null;
  }
  const dn = alias.diff.length ? `(?:${D}|${alias.diff.join('|')})` : `(?:${D})`;
  const zero = new RegExp(`if\\(${ACC}===0\\)\\{assert\\.ok\\(Math\\.abs\\(${ACC}\\)<=?(${NUM})`).exec(b);
  const withZero = f => (f && zero ? { ...f, zeroAbsN: Number(zero[1]) } : f);
  const orAbs = (f, rest) => { const m = new RegExp(`^\\|\\|${dn}<=?(?<t2>${V})${END}`).exec(rest); if (!m) return f; const t2 = part(m.groups.t2); return t2 ? { ...f, orAbs: t2 } : null; };
  const all = (...x) => x.every(v => v !== null);
  let m;
  // the object form
  if ((m = new RegExp(`\\(?(${ID})\\.abs(?:\\?\\?0\\))?\\+\\(?\\1\\.rel(?:\\?\\?0\\))?\\*${A}`).exec(b)) && names.includes(m[1])) return { object: names.indexOf(m[1]) };
  // a helper that switches on a text argument between the ratio (through a sibling helper) and the plain difference
  if ((m = new RegExp(`(?:const|let)(${ID})=(${ID})==='rel'\\?(${ID})\\((${ID}),(${ID})\\):Math\\.abs\\(\\4-\\5\\);assert\\.ok\\(\\1<=?(${V})${END}`).exec(b)) && names.includes(m[2])) {
    const sib = (env.siblings || {})[m[3]], sf = sib ? toleranceForm(sib.body, sib.params, { consts }) : null, tol = part(m[6]);
    return tol && sf && sf.returns === 'ratio' ? { switchOn: names.indexOf(m[2]), tol, relFloor: sf.relFloor } : null;
  }
  // a named ratio compared with a limit
  for (const r of alias.ratio) if ((m = new RegExp(`(?<![\\w$.])${r.name}<=?(?<t>${V})${END}`).exec(b))) {
    const rel = part(m.groups.t); if (!rel || r.floor === null) return null;
    return withZero(orAbs({ rel, relFloor: r.floor, zeroAbs: r.zeroAbs }, b.slice(m.index + m[0].length)));
  }
  // D / scale <= r, the scale written out or named
  if ((m = new RegExp(`${dn}\\/${A}<=?(?<t>${V})${END}`).exec(b))) { const rel = part(m.groups.t); return rel ? withZero(orAbs({ rel }, b.slice(m.index + m[0].length))) : null; }
  if ((m = new RegExp(`${dn}\\/${maxf('')}<=?(?<t>${V})${END}`).exec(b))) { const rel = part(m.groups.t), floor = part(m.groups.fa ?? m.groups.fb); return rel && floor ? withZero(orAbs({ rel, relFloor: floor }, b.slice(m.index + m[0].length))) : null; }
  for (const sc of alias.scale) if ((m = new RegExp(`${dn}\\/${sc.name}<=?(?<t>${V})${END}`).exec(b))) { const rel = part(m.groups.t); return rel && sc.floor ? withZero(orAbs({ rel, relFloor: sc.floor }, b.slice(m.index + m[0].length))) : null; }
  // D <= [a +] r * scale [+ a]
  const lead = `(?:(?<a1>${V})\\+)?`, trail = `(?:\\+(?<a2>${V})${END})?`;
  const absOf = g => { const a1 = part(g.a1), a2 = part(g.a2); if (a1 === null || a2 === null || (a1 && a2)) return null; return a1 || a2; };
  if ((m = new RegExp(`${dn}<=?${lead}(?<r>${V})\\*${maxf('')}${trail}`).exec(b)) || (m = new RegExp(`${dn}<=?${lead}${maxf('')}\\*(?<r>${V})${END}${trail}`).exec(b))) { const abs = absOf(m.groups), rel = part(m.groups.r), floor = part(m.groups.fa ?? m.groups.fb); return all(abs, rel, floor) && rel && floor ? withZero({ rel, abs, relFloor: floor }) : null; }
  if ((m = new RegExp(`${dn}<=?(?<r>${V})\\*\\((?<f>${V})\\+${A}\\)`).exec(b))) { const rel = part(m.groups.r), f = part(m.groups.f); return rel && f ? withZero({ rel, absTimesRel: f }) : null; }
  if ((m = new RegExp(`${dn}<=?${lead}(?<r>${V})\\*${A}${trail}`).exec(b))) { const abs = absOf(m.groups), rel = part(m.groups.r); return all(abs, rel) && rel ? withZero({ rel, abs }) : null; }
  if ((m = new RegExp(`${dn}<=?(?<t>${V})${END}(?!\\+)`).exec(b))) { const abs = part(m.groups.t); return abs ? { abs } : null; }
  // a helper that only returns D or the ratio: the place of the call holds the limit
  if (!/[<>]|assert/.test(b.replace(/=>/g, ''))) {
    if (new RegExp(`^${D}$`).test(b) || new RegExp(`^${ID}\\.reduce\\(\\((${ID}),${ID}(?:,${ID})?\\)=>Math\\.max\\(\\1,${D}\\),0\\)$`).test(b)) return { returns: 'diff' };
    if (new RegExp(`^${D}\\/${A}$`).test(b)) return { returns: 'ratio' };
    if ((m = new RegExp(`^${D}\\/${maxf('')}$`).exec(b))) { const floor = part(m.groups.fa ?? m.groups.fb); return floor ? { returns: 'ratio', relFloor: floor } : null; }
  }
  return null;
}

// the tolerance of one call: exact when the helper's way is known, else whatever number the call gave, as "as tested".
// want is the expected value of the pair (some helpers treat an expected 0 differently); limit is the limit found at
// the place of the call for a helper that only returns the difference.
export function toleranceOf(params, args, form, want, limit) {
  const val = i => (args[i] !== undefined && args[i] !== null ? args[i] : params[i] ? params[i].default : undefined);
  const good = v => typeof v === 'number' && v >= 0 && Number.isFinite(v);
  const get = x => (x === undefined ? undefined : 'n' in x ? x.n : x.field ? (isObj(args[x.p]) && args[x.p][x.field] !== undefined ? args[x.p][x.field] : x.def) : val(x.p));
  if (form && form.returns) {
    if (!good(limit)) return {};
    if (form.returns === 'diff') return { abs: limit };
    const f = get(form.relFloor); return form.relFloor === undefined ? { rel: limit } : good(f) ? { rel: limit, relFloor: f } : {};
  }
  if (form && 'switchOn' in form) {
    const t = get(form.tol), f = get(form.relFloor);
    if (!good(t)) return {};
    const which = args[form.switchOn] ?? String(params[form.switchOn].defaultText || '').replace(/['"`]/g, '');
    return which === 'rel' ? (form.relFloor === undefined ? { rel: t } : good(f) ? { rel: t, relFloor: f } : {}) : { abs: t };
  }
  if (form) {
    if ('object' in form) { const v = val(form.object); if (isObj(v)) { const rel = v.rel ?? v.rtol ?? 0, abs = v.abs ?? v.atol ?? 0; if (good(rel) && good(abs)) return { rel, abs }; } }
    else {
      const rel = get(form.rel), abs = get(form.abs), floor = get(form.relFloor), or = get(form.orAbs), times = get(form.absTimesRel), t = {};
      const allGood = [[form.rel, rel], [form.abs, abs], [form.relFloor, floor], [form.orAbs, or], [form.absTimesRel, times]].every(([f, v]) => f === undefined || good(v));
      if (allGood) {
        if (want === 0 && form.zeroAbsN !== undefined) return { abs: form.zeroAbsN };
        if (want === 0 && form.zeroAbs) return good(rel) ? { abs: rel } : {};
        if (form.rel !== undefined) t.rel = rel;
        if (form.abs !== undefined) t.abs = abs;
        if (form.absTimesRel !== undefined) t.abs = rel * times;
        if (form.relFloor !== undefined && floor > 0) t.relFloor = floor;
        if (form.orAbs !== undefined) { if (!(rel > 0)) return or > 0 ? { abs: or } : {}; t.relFloor = Math.max(t.relFloor || 0, or / rel); if (!t.relFloor) delete t.relFloor; }
        if (Object.keys(t).length) return t;
      }
    }
  }
  for (const [i, p] of params.entries()) {
    if (!TOL.test(p.name) || p.name.toLowerCase() === 'digits') continue;
    const v = val(i);
    if (good(v)) return { asTested: v };
    if (isObj(v)) { const n = [v.rel, v.rtol, v.abs, v.atol].find(good); if (n !== undefined) return { asTested: n }; }
  }
  return {};
}

export function pairsOf(rec, form) {
  const params = rec.params || [], args = rec.args || [];
  const slot = params.map((p, i) => ({ name: p.name, v: args[i], i }));
  const numish = slot.filter(s => hasNumber(s.v) && !TOL.test(s.name));
  let want = numish.find(s => WANT.test(s.name)), got = numish.find(s => GOT.test(s.name) && s !== want);
  if (!want && !got) { got = numish[0]; want = numish[1]; } else if (!want) want = numish.find(s => s !== got); else if (!got) got = numish.find(s => s !== want);
  if (!want || !got) return [];
  const labelSlot = slot.find(s => typeof s.v === 'string' && LABEL.test(s.name)) || slot.find(s => typeof s.v === 'string' && s.v !== '[cut]');
  const label = labelSlot ? labelSlot.v : '';
  const tolFor = w => (rec.helper === 'Math.abs' && typeof rec.limit === 'number' ? { abs: rec.limit } : toleranceOf(params, args, form, w, rec.limit));
  const out = [];
  if (typeof want.v === 'number') { if (typeof got.v === 'number') out.push({ label, path: '', got: got.v, want: want.v, tol: tolFor(want.v) }); return out; }
  for (const leaf of leaves(want.v)) {
    const g = find(got.v, leaf.path);
    if (typeof g === 'number') out.push({ label, path: leaf.path.join('.'), got: g, want: leaf.value, tol: tolFor(leaf.value) });
  }
  return out;
}

// ---- where a wanted number is stored -------------------------------------------------------------------------------
// every distinctive number of a JSON file -> the pointers where it is
export function indexJson(json) {
  const map = new Map();
  for (const { path, value } of leaves(json)) if (distinctive(value)) { const l = map.get(value); if (l) { if (l.length < 6) l.push(path); } else map.set(value, [path]); }
  return map;
}
// the case an entry belongs to: the outermost object on the way that has an id, else the first two steps
export function caseRoot(json, path) {
  let v = json;
  for (let i = 0; i < path.length; i++) {
    v = v[path[i]];
    if (isObj(v) && !Array.isArray(v) && (typeof v.id === 'string' || typeof v.id === 'number')) return { at: path.slice(0, i + 1), node: v, id: String(v.id) };
  }
  // no id on the way: go down while the step is only a container (a list, or an object that holds no number or text of its own)
  const container = v => Array.isArray(v) || (isObj(v) && !Object.values(v).some(x => typeof x === 'number' || typeof x === 'string'));
  let depth = 1, node = json[path[0]];
  while (depth < Math.min(3, path.length - 1) && container(node)) { node = node[path[depth]]; depth++; }
  if (path.length === 1) node = json;
  return { at: path.slice(0, depth), node, id: path.slice(0, depth).join('.') };
}
export const pointer = path => '/' + path.map(s => String(s).replace(/~/g, '~0').replace(/\//g, '~1')).join('/');

const firstText = (o, keys) => { for (const k of keys) if (o && typeof o[k] === 'string' && o[k].trim()) return o[k].trim(); return ''; };
const DATA_KEYS = ['args', 'data', 'input', 'inputs', 'x', 'groups', 'values', 'table', 'options'];

// every string a JSON file says about itself at the top, and its versions list
export function fileSays(json) {
  if (!isObj(json) || Array.isArray(json)) return '';
  const parts = [];
  for (const [k, v] of Object.entries(json)) {
    if (typeof v === 'string' && v.length < 600) parts.push(v);
    else if (/version|tool|made|source|software|generator|meta|about|reference/i.test(k) && isObj(v)) { const s = JSON.stringify(v); if (s.length < 800) parts.push(`${k}: ${s}`); }
  }
  return parts.join(' | ');
}

// ---- which outside tool a text names -------------------------------------------------------------------------------
const R_PACKAGES = ['MASS', 'car', 'emmeans', 'vegan', 'survival', 'lme4', 'nlme', 'psych', 'irr', 'boot', 'sandwich', 'fixest', 'coin', 'epiR', 'DescTools', 'PMCMRplus', 'BayesFactor', 'cmprsk', 'survey', 'qcc', 'MuMIn',
  'nortest', 'NADA', 'EnvStats', 'icenReg', 'geepack', 'gee', 'mmrm', 'drc', 'spdep', 'circular', 'chemCal', 'investr', 'agricolae', 'ratesci', 'clinfun', 'exactRankTests', 'HardyWeinberg', 'VGAM', 'brant', 'AER', 'nnet',
  'clubSandwich', 'rsm', 'FactoMineR', 'GPArotation', 'coxphf', 'marginaleffects', 'lmerTest', 'pbkrtest', 'pROC', 'brunnermunzel', 'ResourceSelection', 'generalhoslem', 'saws', 'geesmv', 'numDeriv', 'WRS2', 'multcomp',
  'mvtnorm', 'lmtest', 'BsMD', 'unrepx', 'AlgDesign', 'pwr', 'rstatix', 'ordinal', 'glmmTMB', 'metafor', 'cocor', 'tolerance', 'pingouin_r', 'trend', 'ca', 'interval', 'cluster', 'pls', 'ade4', 'adegenet', 'hierfstat', 'pegas', 'genepop'];
const PLAIN_WORDS = new Set(['trend', 'ca', 'interval', 'cluster', 'tolerance', 'survey', 'boot', 'car', 'coin', 'gee', 'ordinal', 'survival', 'circular', 'psych', 'pls']);   // package names that are also words: counted only with a version or ::
const PY_LIBS = ['statsmodels', 'pingouin', 'lifelines', 'scikit-learn', 'sklearn', 'pymannkendall', 'ruptures', 'krippendorff', 'scikit-posthocs', 'scikit-bio', 'skbio', 'linearmodels'];
const NUMERIC = ['NumPy', 'mpmath', 'Python', 'pandas', 'patsy'];
const R_FUNCTIONS = /\b(?:t\.test|wilcox\.test|fisher\.test|poisson\.test|oneway\.test|cor\.test|binom\.test|mantelhaen\.test|prop\.test|chisq\.test|kruskal\.test|friedman\.test|shapiro\.test|bartlett\.test|pettitt\.test|hoslem\.test|aov|glm|lm|nls|survreg|coxph|survfit|survdiff|kmeans|cuminc|crr|weighted\.mean|pbeta|confint|TukeyHSD|p\.adjust|quantile|mahalanobis)\b(?=\(| |,|;|$)/;
const SCIPY_ROUTINES = /scipy\.stats|\b(?:ttest_\w+|mannwhitneyu|wilcoxon|friedmanchisquare|ks_2samp|pearsonr|spearmanr|kendalltau|chi2_contingency|fisher_exact|f_oneway|tukey_hsd|binomtest|shapiro|least_squares|curve_fit|chisquare|kruskal|levene|bartlett|brunnermunzel|ncf|nct|quad)\b/;
// words that say the numbers were worked out by code written for the check
const HAND = /brute[- ]force|\bby hand\b|\bhand[- ](?:formula|written|coded|worked)|\bown (?:formulas?|REML|integral|profile|code|ridge)|\bown\b[^.;|]{0,30}\bcode\b|formula coded|\bcoded here\b|\bwritten here\b|\bsecond way\b|matrix algebra|determinants and traces|\bexact (?:rational|fractions|enumeration)|\bfull enumeration|\benumeration of\b|\boracle\b|\bOscail\b[^.|]{0,40}\bcode\b|\bindependent (?:Python |R |NumPy )?(?:implementation|code)\b|\bdense matrices\b|Python fractions|\b\d+ digits\b|\d+-digit/i;
const VER = '(?:version )?v?(\\d+\\.\\d+(?:[.-]\\d+)*)';
const esc = n => n.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
const versionOf = (t, name) => { const m = new RegExp(`(?<![\\w.-])${esc(name)}(?![\\w-])["':= ]{0,4}${VER}`, 'i').exec(t); return m ? m[1] : ''; };

// { kind, tool, version } or null. tool lists the names found; version gives each named tool its own version
// ("R 4.3.3, car 3.1.2") or "not recorded". Conservative: a text that names no tool is not a reference.
export function classifyTool(text) {
  if (!text) return null;
  const t = String(text), found = [];   // { name, at, version, group }
  const add = (name, at, version, group) => { if (at >= 0 && !found.some(f => f.name.toLowerCase() === name.toLowerCase())) found.push({ name, at, version, group }); };
  let m;
  const rVer = /(?<![\w.-])R (?:version )?(\d+\.\d+(?:\.\d+)?)\b/.exec(t) || /"[Rr]":\s*"(?:R version )?(\d+\.\d+(?:\.\d+)?)/.exec(t);
  const rWord = /(?<![\w.'^-])R(?![\w^_'-])(?! chart| charts)/.exec(t) || /\bRscript\b/.exec(t) || /\b[\w-]+\.R\b(?!\w)/.exec(t);
  const pkgs = [];
  for (const mm of t.matchAll(/(?<![\w.])([A-Za-z][\w.]*)::[A-Za-z_.]/g)) pkgs.push({ name: mm[1], at: mm.index, sure: true });
  for (const n of R_PACKAGES) { const at = t.search(new RegExp(`(?<![\\w.-])${esc(n)}(?![\\w-])`)); if (at >= 0 && (!PLAIN_WORDS.has(n) || /^\d+\.\d+[.-]\d/.test(versionOf(t, n)) || new RegExp(`"${esc(n)}":\\s*"\\d`).test(t))) pkgs.push({ name: n, at, sure: true }); }
  const rFn = R_FUNCTIONS.exec(t);
  if (rVer || rWord || pkgs.length) add('R', Math.min(...[rVer, rWord, ...pkgs.map(p => ({ index: p.at }))].filter(Boolean).map(x => x.index)), rVer ? rVer[1] : '', 'R');
  for (const pk of pkgs) if (pk.name !== 'stats' && pk.name !== 'base' && pk.name !== 'jsonlite') add(pk.name, pk.at, versionOf(t, pk.name), 'Rpkg');
  if ((m = /scipy/i.exec(t))) add('SciPy', m.index, versionOf(t, 'scipy'), 'SciPy');
  for (const n of PY_LIBS) if ((m = new RegExp(`(?<![\\w-])${esc(n)}(?![\\w-])`, 'i').exec(t))) add(n, m.index, versionOf(t, n), 'py');
  for (const n of NUMERIC) if ((m = new RegExp(`(?<![\\w-])${n}(?![\\w-])`, 'i').exec(t))) add(n, m.index, versionOf(t, n), 'numeric');
  if ((m = /\bNIST\b/.exec(t))) add('NIST', m.index, '', 'NIST');
  if ((m = /\b(SAS|Stata|SPSS|Minitab|G\*Power|nQuery|JMP|MATLAB|Mathematica|WinNonlin|CircaCompare|MetaCycle)\b/.exec(t))) add(m[1], m.index, versionOf(t, m[1]), 'other');
  const versions = () => { const v = found.filter(f => f.version).map(f => `${f.name} ${f.version}`); return v.length ? v.join(', ') : 'not recorded'; };
  const names = main => [main, ...found.filter(f => f.name !== main).sort((a, b) => a.at - b.at).map(f => f.name)].slice(0, 6).join(', ');
  const scriptOnly = /\b[\w-]+\.py\b/.test(t) && !SCIPY_ROUTINES.test(t);   // "make_refs_x.py, Python 3.13, NumPy 2.5.3, SciPy 1.18.1": a script, no routine named
  const hand = HAND.test(t) || scriptOnly, has = g => found.some(f => f.group === g);
  // words that say outright the numbers were worked out again by code: a routine name elsewhere in the text does not undo them
  const strong = /\bsecond way\b|\bwritten again\b|\bcoded here\b|brute[- ]force|\bown\b[^.;|]{0,30}\bcode\b|\bOscail\b[^.|]{0,40}\bcode\b/i.test(t);
  const rRoutine = has('Rpkg') || (has('R') && !!rFn && !strong), pyRoutine = has('py') || (has('SciPy') && ((SCIPY_ROUTINES.test(t) && !strong) || !hand));
  const library = rRoutine || pyRoutine || (has('R') && !hand) || has('NIST') || has('other');
  if (!library) {
    if (hand || has('numeric')) { found.sort((a, b) => (a.group === 'R' ? -1 : 0) - (b.group === 'R' ? -1 : 0)); return { kind: 'independent code', tool: `code written for the check${found.length ? ' (' + found.map(f => f.name).join(', ') + ')' : ''}; no library routine is named`, version: versions() }; }
    if (/\bpublished\b|\bworked example\b|\btextbook\b|\bet al\.?\b.*\b(19|20)\d\d\b|\b(19|20)\d\d\b.*\b[Tt]able \d/.test(t)) return { kind: 'published', tool: 'published values', version: 'not recorded' };
    return null;
  }
  // the first named statistical tool gives the kind
  const main = found.filter(f => ['R', 'SciPy', 'py', 'NIST', 'other'].includes(f.group) && !(f.group === 'R' && hand && !rRoutine) && !(f.group === 'SciPy' && hand && !pyRoutine && !has('py'))).sort((a, b) => a.at - b.at)[0];
  found.sort((a, b) => (a === main ? -1 : b === main ? 1 : a.at - b.at));
  const kind = { R: 'R', SciPy: 'SciPy', py: 'Python', NIST: 'NIST', other: 'other software' }[main.group];
  return { kind, tool: names(main.name), version: versions() };
}

// the tool of one case: its own source text first; what the file says about itself fills in versions, or stands in when
// the case says nothing; a comment in the test is the last resort
export function toolOf(own, fileText, commentText) {
  const mine = classifyTool(own);
  if (mine) {
    const file = fileText ? classifyTool(fileText) : null;
    if (file && file.version !== 'not recorded') {
      const have = new Set((mine.version === 'not recorded' ? [] : mine.version.split(', ')).map(v => v.split(' ')[0].toLowerCase()));
      const namesMine = mine.tool.replace(/^code written for the check \(|\); no library routine is named$/g, '').split(', ').map(n => n.toLowerCase());
      const extra = file.version.split(', ').filter(v => namesMine.includes(v.split(' ')[0].toLowerCase()) && !have.has(v.split(' ')[0].toLowerCase()));
      if (extra.length) mine.version = [...(mine.version === 'not recorded' ? [] : [mine.version]), ...extra].join(', ');
    }
    return { ...mine, said: own };
  }
  const file = classifyTool(fileText);
  if (file) return { ...file, said: fileText };
  const c = classifyTool(commentText);
  return c ? { ...c, said: commentText } : null;
}

// ---- the test source -----------------------------------------------------------------------------------------------
export function indexLiterals(source) {
  const map = new Map(), lines = source.split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/(?<![\w.])-?\d*\.\d+(?:e[-+]?\d+)?|(?<![\w.])-?\d+e-\d+/gi)) {
      const v = Number(m[0]);
      if (distinctive(v) && !map.has(v)) map.set(v, i + 1);
    }
  });
  return map;
}
const commentOf = line => { const i = line.indexOf('//'); return i >= 0 ? line.slice(i + 2).trim() : (/^\s*\/?\*/.test(line) ? line.replace(/^\s*\/?\*+\/?/, '').trim() : ''); };
// what the comments say about the number on this line: the nearest comment above that names a tool, else the file's opening comment
export function toolNearLine(source, line) {
  const lines = source.split('\n');
  for (let i = line - 1; i >= Math.max(0, line - 13); i--) {
    const c = commentOf(lines[i] || ''), k = classifyTool(c);
    if (k) return { ...k, call: c.slice(0, 400), where: `comment at line ${i + 1}` };
  }
  const head = [];
  for (const l of lines.slice(0, 25)) { if (/^\s*(\/\/|\/\*|\*)/.test(l)) head.push(commentOf(l)); else if (l.trim() !== '') break; }
  const k = classifyTool(head.join(' '));
  return k ? { ...k, call: head.join(' ').slice(0, 600), where: 'opening comment of the test file' } : null;
}
// the title of the test a line belongs to: the nearest line at or above it that starts a test
export function titleAt(source, line) {
  const lines = source.split('\n');
  for (let i = line - 1; i >= 0; i--) {
    const m = /(?<![.\w])(?:test|it)\(\s*(.{1,220})/.exec(lines[i] || '');
    if (m) { const s = /^(['"`])((?:\\.|(?!\1).)*)\1/.exec(m[1]) || /^[\w.]+ \+ (['"`])((?:\\.|(?!\1).)*)\1/.exec(m[1]); return s ? s[2].replace(/^[:\s]+/, '').trim() : ''; }
  }
  return '';
}

// what a stored case says about itself: its fn and its note. The title of the test that read the case is not used: one
// test may read cases of several statistics.
export function methodText(node, title, id) {
  const fn = firstText(node, ['fn', 'template', 'test', 'method']), note = firstText(node, ['note', 'title', 'description', 'what', 'label', 'name']);
  return [fn, note].filter(Boolean).join('; ') || id;
}

// ---- joining a file's recorded calls to its references ----------------------------------------------------------------
// evidence: what capture.mjs wrote; sources: { path: text } of the test files; jsons: { path: parsed JSON } of the files read
// returns { checks: [...], others: n } where each check has a reference and others counts comparisons with none
// a helper that answered "false", or threw, inside a test that passed was expected to (a "these must differ" check, a
// deliberate error under assert.throws); it counts as a disagreement only when the test file failed
export function joinFile(testFile, evidence, sources, jsons, rel, fileFailed = false) {
  const idx = new Map(Object.entries(jsons).map(([p, j]) => [p, indexJson(j)]));
  const says = new Map(Object.entries(jsons).map(([p, j]) => [p, fileSays(j)]));
  const lit = new Map(Object.entries(sources).map(([p, s]) => [p, indexLiterals(s)]));
  const checks = [], unnamed = new Set();
  let others = 0, lastCase = '';
  const forms = new Map();   // "file index:helper index" -> the tolerance form of that helper
  const constsOf = new Map();
  (evidence.wrapped || []).forEach((w, fi) => {
    const env = { consts: w.consts || {}, siblings: Object.fromEntries((w.defs || []).map(d => [d.name, d])) };
    (w.defs || []).forEach((d, i) => { forms.set(`${fi}:${i}`, toleranceForm(d.body, d.params, env)); constsOf.set(`${fi}:${i}`, env.consts); });
  });
  for (const rec of evidence.records || []) {
    if (rec.outer) continue;
    if (rec.mustDiffer || (rec.nestedNoVerdict && typeof rec.limit !== 'number')) { others++; continue; }
    if ((rec.saidFalse || rec.ok === false) && !fileFailed) { others++; continue; }   // also a throw the test expected (assert.throws around a deliberate error)
    const src = rel(rec.file);
    const form = typeof rec.def === 'string' ? forms.get(rec.def) : null;
    // a default written as a named number of the test file (tol = TOL)
    const named = typeof rec.def === 'string' ? constsOf.get(rec.def) : null;
    if (named && (rec.params || []).some(p => p.default === undefined && typeof named[p.defaultText] === 'number')) rec.params = rec.params.map(p => (p.default === undefined && typeof named[p.defaultText] === 'number' ? { ...p, default: named[p.defaultText] } : p));
    for (const p of pairsOf(rec, form)) {
      // a comparison with no verdict of its own (Math.abs(a - b), or a helper that returns the difference) may be a
      // "these must differ" check: it is shown only when the two numbers agree closely; the test's result covers the rest
      if (rec.noVerdict && typeof rec.limit !== 'number' && !(Math.abs(p.got - p.want) <= VERDICTLESS * Math.max(1, Math.abs(p.want)))) { others++; continue; }
      let hit = null;
      for (const flip of [false, true]) {
        const want = flip ? p.got : p.want;
        for (const [jp, map] of idx) {
          const at = map.get(want);
          if (!at) continue;
          const roots = at.map(a => ({ a, root: caseRoot(jsons[jp], a) }));
          const pick = roots.find(r => jp + '#' + r.root.id === lastCase) || roots[0];
          hit = { flip, json: jp, path: pick.a, root: pick.root };
          break;
        }
        if (hit) break;
      }
      const base = { testFile, file: src, line: rec.line, helper: rec.helper, label: p.label, ok: rec.ok !== false && !rec.saidFalse, tol: p.tol };
      if (hit) {
        const got = hit.flip ? p.want : p.got, want = hit.flip ? p.got : p.want, node = hit.root.node;
        const own = isObj(node) ? firstText(node, ['source', 'call', 'r', 'r_call', 'code', 'ref', 'reference', 'tool', 'made_by', 'origin', 'from', 'kind']) : '';
        const near = toolNearLine(sources[src] || '', rec.line);
        const tool = toolOf(own, says.get(hit.json), near ? near.call : '');
        if (!tool) { others++; unnamed.add(hit.json); continue; }
        const said = tool.said === own ? own : tool.said === says.get(hit.json) ? tool.said : `${near.call} (${near.where})`;
        lastCase = hit.json + '#' + hit.root.id;
        const name = hit.path.slice(hit.root.at.length).filter((s, i) => !(i === 0 && /^(expect|expected|want|ref|values|result|results|out)$/.test(s))).join('.') || p.label || 'value';
        const dataKey = isObj(node) && !Array.isArray(node) ? DATA_KEYS.find(k => node[k] !== undefined && isObj(node[k])) : undefined;
        const tol = p.tol;
        checks.push({ ...base, tol, got, want, caseId: hit.root.id, caseKey: lastCase, name,
          method: methodText(isObj(node) ? node : {}, titleAt(sources[src] || '', rec.line), hit.root.id),
          fn: isObj(node) ? ['fn', 'template', 'item', 'method', 'test', 'analysis', 'stat', 'statistic', 'name', 'kind'].map(k => node[k]).filter(v => typeof v === 'string' && v.length < 60).join(' ') : '',
          tool: { kind: tool.kind, tool: tool.tool, version: tool.version }, call: (said || 'not recorded').slice(0, 400),
          stored: { storedIn: hit.json, at: pointer(hit.root.at) }, data: { storedIn: hit.json, at: pointer(dataKey ? [...hit.root.at, dataKey] : hit.root.at) },
          title: titleAt(sources[src] || '', rec.line) });
        continue;
      }
      const lmap = lit.get(src);
      let l = lmap && (lmap.get(p.want) ?? lmap.get(-p.want)), got = p.got, want = p.want;
      if (l === undefined && lmap) { l = lmap.get(p.got) ?? lmap.get(-p.got); if (l !== undefined) { got = p.want; want = p.got; } }
      const tool = l !== undefined ? toolNearLine(sources[src], l) : null;
      if (!tool) { others++; continue; }
      const title = titleAt(sources[src], rec.line) || titleAt(sources[src], l);
      const caseId = `${src.split('/').pop().replace(/\.test\.\w+$/, '')}: ${title || 'line ' + l}`.slice(0, 120);
      lastCase = src + '#' + caseId;
      checks.push({ ...base, got, want, caseId, caseKey: lastCase, name: p.label || `value at line ${l}`, method: title || `reference numbers at line ${l}`, fn: '',
        tool: { kind: tool.kind, tool: tool.tool, version: tool.version }, call: `${tool.call} (${tool.where})`,
        stored: { storedIn: src, at: `line ${l}` }, data: { storedIn: src, at: `test "${title}"`.slice(0, 200) }, title, literalLine: l });
    }
  }
  return { checks, others, unnamed: [...unnamed] };
}

// ---- which of a file's checks belong to a statistic ----------------------------------------------------------------
const STOP = new Set(['with', 'test', 'tests', 'from', 'after', 'only', 'named', 'their', 'more', 'than', 'each', 'when', 'then', 'into', 'over', 'three', 'both', 'kept', 'etc', 'and', 'for', 'the', 'one', 'two', 'way', 'exact', 'interval', 'intervals', 'value', 'values', 'data', 'model', 'models', 'method', 'methods', 'analysis', 'sample', 'samples', 'small', 'large', 'curve', 'curves', 'effect', 'effects', 'error', 'errors', 'means', 'mean', 'design', 'designs', 'based', 'rate', 'rates', 'time', 'plot', 'plots', 'check', 'checks', 'against', 'beside', 'primary', 'other', 'others', 'such', 'that', 'this', 'any', 'all', 'per']);
export const keywords = name => [...new Set(name.toLowerCase().replace(/[^a-z0-9^ ]+/g, ' ').split(/\s+/).filter(w => (w.length >= 4 || /^[a-z]\d|\d[a-z]|^(icc|auc|roc|gee|pca|cfa|efa|irt|sem|did|lod|loq|fdr|bic|aic|tost|mmrm|mad)$/.test(w)) && !STOP.has(w)))];
// what a case is called by itself: its id and its fn (and like fields of the stored case), split into words
const own = c => `${c.caseId} ${c.fn || ''}`;
const ownWords = c => new Set(own(c).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));

// The checks of a file that belong to a statistic. Only a case's own id or fn decides (never a test title, a note or
// the reference text): a hand rule (select.match, a pattern read against "id fn"), else an id that starts with the
// statistic's id, else a word of the statistic's name that is a word of the id or fn. A case made from numbers typed
// into a test has no id of its own (its id is the test title), so only a hand rule can pick it. No file is taken whole.
export function checksForRow(row, checks, sharedBy, select) {
  if (select && select.match) {
    // one pattern for every file, or a pattern for each named file (a file not named gives no case)
    const pattern = typeof select.match === 'string' ? select.match : (Object.entries(select.match).find(([f]) => (select.file || '').endsWith(f)) || [])[1];
    if (!pattern) return { checks: [], how: 'no case of this file is chosen for this statistic (hand rule)' };
    const re = new RegExp(pattern, 'i');
    return { checks: checks.filter(c => re.test(own(c))), how: `chosen by hand from each case's id and fn: /${pattern}/` };
  }
  // the statistic's id as a whole token of the case's id or fn: "2.1.welch", template "C2.1" (C for catalogue), item "2.1"
  const idToken = new RegExp(`(?<![\\d.A-Za-z])C?${row.id.replace('.', '\\.')}(?![\\d])(?!\\.\\d)`);
  const pre = checks.filter(c => c.literalLine === undefined && idToken.test(own(c)));
  if (pre.length) return { checks: pre, how: `cases whose id or fn carries the statistic's id ${row.id}` };
  const words = keywords(row.name);
  const hit = checks.filter(c => { if (c.literalLine !== undefined) return false; const w = ownWords(c); return words.some(k => w.has(k)); });
  return { checks: hit, how: `cases whose own id or fn has the word ${words.map(w => `"${w}"`).join(' or ') || '(no usable word)'}` };
}

// ---- reference-case file ---------------------------------------------------------------------------------------------
const cleanTol = (t, c) => (Object.keys(t).length ? t : { statedIn: `${c.file}:${c.line}` });
const HAND_KIND = 'independent code';
// Every value is judged again here by its printed tolerance: "pass" only when the difference is inside it; "FAIL" when
// the proof test itself failed on it; "not judged" when the tolerance cannot be judged (as tested, set in the test) or
// when the difference is outside the printed tolerance although the test passed (the test then applied another rule).
export function buildCaseFile(row, checks) {
  const byCase = new Map();
  for (const c of checks) { if (!byCase.has(c.caseKey)) byCase.set(c.caseKey, []); byCase.get(c.caseKey).push(c); }
  const cases = [], ids = new Set();
  for (const list of byCase.values()) {
    const c0 = list[0];
    let id = c0.caseId; for (let n = 2; ids.has(id); n++) id = `${c0.caseId} (${n})`; ids.add(id);
    const seen = new Set(), expected = [], obtained = [];
    for (const c of list) {
      const tolerance = cleanTol(c.tol, c), key = [c.name, c.want, c.got, JSON.stringify(tolerance), c.ok].join('|');
      if (seen.has(key)) continue;   // exactly the same check twice
      seen.add(key);
      let name = c.name; for (let n = 2; expected.some(e => e.name === name); n++) name = `${c.name} (${n})`;
      const judged = within(c.got, c.want, tolerance);
      const verdict = !c.ok ? 'FAIL' : judged === true ? 'pass' : 'not judged';
      expected.push({ name, value: c.want, tolerance });
      obtained.push({ name, got: c.got, verdict, ok: verdict === 'pass', line: c.line, outside: c.ok && judged === false });
    }
    const totals = { values: expected.length, pass: obtained.filter(o => o.verdict === 'pass').length, notJudged: obtained.filter(o => o.verdict === 'not judged').length, fail: obtained.filter(o => o.verdict === 'FAIL').length };
    if (expected.length > KEEP_VALUES) {   // a long case keeps every value that is not a pass first, then the first values
      const keep = new Set(obtained.map((o, i) => i).filter(i => obtained[i].verdict === 'FAIL'));
      for (let i = 0; i < expected.length && keep.size < KEEP_VALUES; i++) if (obtained[i].verdict === 'not judged') keep.add(i);
      for (let i = 0; i < expected.length && keep.size < KEEP_VALUES; i++) keep.add(i);
      const idx = [...keep].sort((a, b) => a - b), e2 = idx.map(i => expected[i]), o2 = idx.map(i => obtained[i]);
      expected.length = 0; obtained.length = 0; expected.push(...e2); obtained.push(...o2);
    }
    cases.push({ totals, hand: c0.tool.kind === HAND_KIND, file: { id, method: c0.method, data: c0.data, reference: { kind: c0.tool.kind, tool: c0.tool.tool, version: c0.tool.version, call: c0.call, ...c0.stored }, expected, test: { file: c0.testFile, line: c0.line }, obtain: { by: 'test-run' } }, obtained });
  }
  const sum = (list, k) => list.reduce((n, c) => n + c.totals[k], 0), lib = cases.filter(c => !c.hand), hand = cases.filter(c => c.hand);
  const recorded = { cases: cases.length, values: sum(cases, 'values'), pass: sum(lib, 'pass'), handPass: sum(hand, 'pass'), notJudged: sum(cases, 'notJudged'), fail: sum(cases, 'fail'), libCases: lib.length, handCases: hand.length };
  const rank = c => (c.totals.fail ? 0 : c.totals.pass && !c.hand ? 1 : c.totals.pass ? 2 : 3);
  const kept = cases.length > KEEP_CASES ? [...cases].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(KEEP_CASES, cases.filter(c => c.totals.fail).length)) : cases;
  return { file: { format: FORMAT, statistic: { id: row.id, name: row.name }, cases: kept.map(c => c.file) }, obtained: kept.map(c => c.obtained), recorded };
}

// A row of STATS-LIST that names several statistics ("Epsilon squared, Kendall W") is judged part by part. parts gives a
// pattern for each part, read against each chosen case's own id and fn and against the names of its checked values. A
// part with no case or value of its own is "no outside reference found".
export function partResults(row, checks, parts, testsFailed) {
  return Object.entries(parts).map(([name, pattern]) => {
    const re = pattern ? new RegExp(pattern, 'i') : null;
    const mine = re ? checks.filter(c => re.test(own(c)) || re.test(String(c.name))) : [];
    if (!mine.length) return { name, result: 'NO OUTSIDE REFERENCE FOUND', cases: 0, values: 0 };
    const built = buildCaseFile(row, mine);
    return { name, result: pageResult(built, testsFailed), cases: built.recorded.cases, values: built.recorded.pass + built.recorded.handPass };
  });
}
// the row is a full pass only when every part passes
export function rowResult(base, parts) {
  if (!parts || !parts.length || base === 'FAIL' || base === 'NO OUTSIDE REFERENCE FOUND') return base;
  if (parts.every(p => p.result === 'PASS')) return 'PASS';
  if (base === 'PASS' || parts.some(p => p.result === 'PASS')) return 'PASS IN PART';
  return base;
}

// the result of a page. PASS needs at least one value inside its printed tolerance against a library or tool.
export function pageResult(built, testsFailed) {
  if (!built) return 'NO OUTSIDE REFERENCE FOUND';
  const r = built.recorded;
  if (testsFailed || r.fail) return 'FAIL';
  if (r.pass) return 'PASS';
  if (r.handPass) return 'HAND-WRITTEN CHECK';
  return 'NOT JUDGED';
}

// ---- pages -----------------------------------------------------------------------------------------------------------
export const num = v => (typeof v !== 'number' ? String(v) : Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : String(Number(v.toPrecision(15))));
const tolText = t => ('statedIn' in t ? `set in ${t.statedIn}` : [['rel', 'rel'], ['abs', 'abs'], ['asTested', 'as tested']].filter(([k]) => k in t).map(([k, w]) => `${w} ${num(t[k])}${k === 'rel' && t.relFloor ? ` of the larger of ${num(t.relFloor)} and the expected value` : ''}`).join(', '));
const cell = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const short = (s, n) => (s.length > n ? s.slice(0, n) + ' ...' : s);
export const pageName = id => id.replace('.', '-') + '.md';
export const VERDICTLESS = 1e-3;
export const MAX_CASES = 8, MAX_VALUES = 20, KEEP_CASES = 30, KEEP_VALUES = 40;

// r: { row, result: 'PASS' | 'FAIL' | 'NO OUTSIDE REFERENCE FOUND', caseFile, obtained, runs: [{ file, tests, pass, fail, ... }], searched: [...], others, how: [...] }
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function renderPage(r, meta, dataText = () => '') {
  const L = [];
  L.push(`# ${r.row.id} ${r.row.name}`, '');
  const rec = r.recorded || { cases: 0, values: 0, pass: 0, handPass: 0, notJudged: 0, fail: 0, libCases: 0, handCases: 0 };
  const more = [rec.handPass && r.result === 'PASS' ? `${plural(rec.handPass, 'more value agrees', 'more values agree')} with code written for the check (not a library)` : '', rec.notJudged ? `${plural(rec.notJudged, 'value was', 'values were')} compared by the proof tests but could not be judged here` : ''].filter(Boolean).join('; ');
  if (r.result === 'PASS') L.push(`**PASS**: ${plural(rec.pass, 'value', 'values')} from ${plural(rec.libCases, 'reference case', 'reference cases')} agree with the outside tool within the printed tolerance${more ? '; ' + more : ''}.`);
  else if (r.result === 'PASS IN PART') { const ok = (r.parts || []).filter(p => p.result === 'PASS'), rest = (r.parts || []).filter(p => p.result !== 'PASS'); L.push(`**PASS IN PART**: ${ok.length} of ${(r.parts || []).length} parts of this row agree with an outside tool within the printed tolerance (${ok.map(p => p.name).join(', ') || 'none by name'}); not shown for ${rest.map(p => `${p.name} (${WORD[p.result]})`).join(', ')}.`); }
  else if (r.result === 'HAND-WRITTEN CHECK') L.push(`**CHECKED ONLY AGAINST CODE WRITTEN FOR THE CHECK**: ${plural(rec.handPass, 'value agrees', 'values agree')} with numbers from code written for the check (a script or a calculation by hand; the source names no library routine), within the printed tolerance${rec.notJudged ? '; ' + more : ''}.`);
  else if (r.result === 'NOT JUDGED') L.push(`**NOT JUDGED**: ${plural(rec.notJudged, 'value was', 'values were')} compared by the proof tests, which passed, but the tolerance the tests applied could not be read, so this page does not show a pass.`);
  else if (r.result === 'FAIL') L.push(`**FAIL**: ${rec.fail ? `${rec.fail} of ${rec.values} reference values disagree` : 'a proof test failed'}.`);
  else L.push('**NO OUTSIDE REFERENCE FOUND**: this page does not show the statistic as checked against R, SciPy or another outside tool.');
  if (r.parts && r.parts.length) { L.push('', '| part | result | cases | values passed |', '|---|---|---|---|'); for (const p of r.parts) L.push(`| ${cell(p.name)} | ${WORD[p.result]} | ${p.cases || ''} | ${p.values || ''} |`); }
  L.push('', `Checked ${meta.date}, Tally at commit ${meta.commit}, Node ${meta.node}. Reference case file: ${r.caseFile ? `[engine/reference/cases/${r.row.id}.json](../../engine/reference/cases/${r.row.id}.json)` : 'none'}.`, '');
  L.push('| proof test | tests | passed | failed |', '|---|---|---|---|');
  for (const run of r.runs) L.push(`| [${run.file}](../../${run.file}) | ${run.tests} | ${run.pass} | ${run.fail}${run.note ? ' (' + run.note + ')' : ''} |`);
  for (const n of r.notFound || []) L.push(`| ${n} | not found | | |`);
  if (!r.runs.length && !(r.notFound || []).length) L.push('| none named in STATS-LIST.md | | | |');
  L.push('');
  if (r.caseFile) {
    const rank = o => (o.verdict === 'FAIL' ? 0 : o.verdict === 'not judged' ? 1 : 2), worst = i => Math.min(...r.obtained[i].map(rank));
    const order = r.caseFile.cases.map((c, i) => i).sort((a, b) => worst(a) - worst(b));
    const shown = order.slice(0, Math.max(MAX_CASES, order.filter(i => worst(i) === 0).length));
    for (const i of shown) {
      const c = r.caseFile.cases[i], ob = r.obtained[i], hand = c.reference.kind === HAND_KIND;
      L.push(`## ${cell(c.id)}`, '', `Method: ${short(c.method, 400)}`, '', `${hand ? 'Checked against' : 'Reference'}: ${c.reference.tool}. Versions: ${c.reference.version}. Source text: ${short(c.reference.call, 400)}. Stored in \`${c.reference.storedIn}\` at \`${c.reference.at}\`.`, '');
      const d = dataText(c.data);
      L.push(`Data: ${d ? '`' + short(d, 500).replace(/`/g, "'") + '`' : `\`${c.data.storedIn}\` at \`${c.data.at}\``}`, '');
      L.push('| value | expected | obtained | difference | tolerance | result |', '|---|---|---|---|---|---|');
      const rows = c.expected.map((e, j) => ({ e, o: ob[j] })).sort((a, b) => rank(a.o) - rank(b.o));
      const n = Math.max(MAX_VALUES, rows.filter(x => x.o.verdict === 'FAIL').length);
      for (const { e, o } of rows.slice(0, n)) L.push(`| ${cell(e.name)} | ${num(e.value)} | ${num(o.got)} | ${num(Number(Math.abs(o.got - e.value).toPrecision(3)))} | ${tolText(e.tolerance)} | ${o.verdict === 'not judged' && o.outside ? 'not judged (outside the printed tolerance; the test applied another rule)' : o.verdict} |`);
      if (rows.length > n) { const rest = rows.slice(n), nj = rest.filter(x => x.o.verdict === 'not judged').length; L.push('', `${rest.length} more values of this case are in the case file (${rest.length - nj} pass, ${nj} not judged).`); }
      L.push('', `Test: [${c.test.file}](../../${c.test.file}) line ${c.test.line}.`, '');
    }
    if (order.length > shown.length) L.push(`${order.length - shown.length} more cases are in the case file.`, '');
  }
  if (r.result === 'NO OUTSIDE REFERENCE FOUND') { L.push('## Places searched', ''); for (const x of r.searched) L.push(`- ${x}`); L.push(''); }
  else if (r.how && r.how.length) { L.push('## How the cases were chosen', ''); for (const x of r.how) L.push(`- ${x}`); L.push(''); }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

const WORD = { PASS: 'pass', 'PASS IN PART': 'pass in part', FAIL: '**FAIL**', 'HAND-WRITTEN CHECK': 'checked only against code written for the check', 'NOT JUDGED': 'not judged', 'NO OUTSIDE REFERENCE FOUND': 'no outside reference found', 'NOT RUN': 'not yet run' };
export function renderIndex(summary, meta, doneRows) {
  const rows = doneRows.map(r => summary[r.id] || { id: r.id, name: r.name, result: 'NOT RUN', cases: 0, values: 0, reference: '' });
  const count = k => rows.filter(r => r.result === k).length;
  const L = ['# Tally: a report for each statistical test', '',
    `Each statistic marked done in [STATS-LIST.md](../STATS-LIST.md) has one page. A page shows the numbers an outside tool (R, SciPy or another named one) gave, the numbers Tally gives for the same data, the allowed difference and the result. A value counts as a pass only when its difference is inside the printed tolerance; a statistic with no outside reference, or whose values could not be judged, is listed as such and is never shown as passed. A row that names several statistics is a pass only when each of them has a reference of its own; otherwise it is a pass in part and the parts are named. Made by \`node tools/make-test-reports.mjs\` in \`tally/\`; last full run ${meta.date} at commit ${meta.commit}.`, '',
    '| result | statistics |', '|---|---|', `| pass against a library or tool | ${count('PASS')} |`, `| pass in part | ${count('PASS IN PART')} |`, `| checked only against code written for the check | ${count('HAND-WRITTEN CHECK')} |`, `| not judged | ${count('NOT JUDGED')} |`, `| fail | ${count('FAIL')} |`, `| no outside reference found | ${count('NO OUTSIDE REFERENCE FOUND')} |`];
  if (count('NOT RUN')) L.push(`| not yet run | ${count('NOT RUN')} |`);
  L.push(`| total done | ${rows.length} |`, '', '| id | statistic | result | reference | cases | values passed | not judged |', '|---|---|---|---|---|---|---|');
  const word = r => (r.result === 'PASS IN PART' && r.parts ? `pass in part: ${[...r.parts.filter(p => p.result === 'PASS'), ...r.parts.filter(p => p.result !== 'PASS')].map(p => `${p.name} ${WORD[p.result]}`).join('; ')}` : WORD[r.result]);
  for (const r of rows) L.push(`| ${r.id} | ${r.result === 'NOT RUN' ? cell(r.name) : `[${cell(r.name)}](${pageName(r.id)})`} | ${cell(word(r))} | ${cell(r.reference || '')} | ${r.cases || ''} | ${r.values || ''} | ${r.notJudged || ''} |`);
  return L.join('\n') + '\n';
}

// the case file as text: one expected value per line
export function caseFileText(file) {
  const head = JSON.stringify({ format: file.format, statistic: file.statistic });
  const cases = file.cases.map(c => {
    const { expected, ...rest } = c;
    return '  ' + JSON.stringify(rest).slice(0, -1) + ',\n   "expected": [\n' + expected.map(e => '    ' + JSON.stringify(e)).join(',\n') + '\n   ]}';
  });
  return head.slice(0, -1) + ',\n "cases": [\n' + cases.join(',\n') + '\n ]}\n';
}
// one reference label per kind for the index: "R 4.3.3; SciPy 1.18.1"
export function referenceLabel(file) {
  const by = new Map();
  for (const c of file.cases) {
    const r = c.reference, k = r.kind === HAND_KIND ? 'code written for the check' : r.kind === 'published' ? 'published values' : r.tool.split(',')[0];
    const v = (r.version === 'not recorded' ? [] : r.version.split(', ')).find(x => x.split(' ')[0].toLowerCase() === k.toLowerCase());
    if (!by.has(k) || !by.get(k)) by.set(k, v ? v.split(' ')[1] : '');
  }
  return [...by].map(([k, v]) => (v ? `${k} ${v}` : k)).join('; ');
}
