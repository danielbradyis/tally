/* Tally figures: ready-made equations, and the equation of a fitted curve with its numbers in.
   TallyFigures.equationLibrary.list()            -> every entry { id, group, name, line, params, model }
   TallyFigures.equationLibrary.get(id)           -> one entry, or null
   TallyFigures.equationLibrary.fitted(model, fit, options) -> { ok, line, values, entry } or { ok: false, reason, message }
   An entry's `line` is a typed line for TallyFigures.equation (equation.js), which reads and draws it; the person
   can edit it like any typed line. `params` are the names in the line that stand for fitted or given values.
   `model` is the name of the curve in the engine (tally/engine/nls/models.mjs, MODELS) when the entry is that
   curve: the line then has the engine's own form and parameter names, so the drawn equation is the fitted one
   (tests/figures/equation-library.test.mjs works both out at fixed values and compares them). `model` is null
   for an entry the engine does not fit under that name.
   Nothing here works a formula out and nothing is evaluated (no eval, no Function): fitted() swaps parameter
   names for rounded numbers in the checked tree and asks equation.js for the typed line.
   Names and sentences are in NAMES and WORDS; the screen words them through tr().
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const GROUPS = ['summary', 'qpcr', 'curve', 'line'];
  const GROUP_NAMES = { summary: 'Mean and spread', qpcr: 'qPCR', curve: 'Curves', line: 'Lines' };
  const NAMES = {
    'mean-sd': 'Mean ± SD',
    'mean-sem': 'Mean ± SEM',
    'fold-ddcq': 'Fold change, 2^(−ΔΔCq) (older view)',
    'ratio-efficiency': 'Efficiency-corrected ratio',
    'michaelis-menten': 'Michaelis-Menten',
    hill: 'Hill',
    'logistic-3': 'Dose-response, 3 parameters (3PL)',
    'logistic-4': 'Dose-response, 4 parameters (4PL)',
    'logistic-5': 'Dose-response, 5 parameters (5PL)',
    exponential: 'Exponential growth or decay',
    'exponential-plateau': 'Exponential decay to a plateau',
    rise: 'Rise to a plateau',
    'logistic-growth': 'Logistic growth',
    gompertz: 'Gompertz growth',
    linear: 'Straight line',
    quadratic: 'Polynomial (second order)',
    cubic: 'Polynomial (third order)',
  };
  /* id, group, typed line, parameter names, engine model. The curve lines with a model are the forms in models.mjs. */
  const RAW = [
    ['mean-sd', 'summary', 'SD = sqrt(sum((x - mean(x))^2) / (n - 1))', [], null],
    ['mean-sem', 'summary', 'SEM = SD / sqrt(n)', [], null],
    ['fold-ddcq', 'qpcr', 'fold change = 2^-ΔΔCq', [], null],
    ['ratio-efficiency', 'qpcr', 'ratio = E_target^ΔCq_target / E_ref^ΔCq_ref', ['E_target', 'E_ref'], null],
    ['michaelis-menten', 'curve', 'y = Vm * x / (K + x)', ['Vm', 'K'], 'MM'],
    ['hill', 'curve', 'y = V_max * x^n / (K^n + x^n)', ['V_max', 'K', 'n'], null],
    ['logistic-3', 'curve', 'y = d / (1 + (x / e)^b)', ['b', 'd', 'e'], 'LL3'],
    ['logistic-4', 'curve', 'y = c + (d - c) / (1 + (x / e)^b)', ['b', 'c', 'd', 'e'], 'LL4'],
    ['logistic-5', 'curve', 'y = c + (d - c) / (1 + (x / e)^b)^f', ['b', 'c', 'd', 'e', 'f'], 'LL5'],
    ['exponential', 'curve', 'y = a * exp(k * x)', ['a', 'k'], 'EXP'],
    ['exponential-plateau', 'curve', 'y = c + a * exp(k * x)', ['a', 'k', 'c'], 'EXP3'],
    ['rise', 'curve', 'y = A * (1 - exp(-k * x))', ['A', 'k'], 'RISE'],
    ['logistic-growth', 'curve', 'y = A / (1 + exp(-k * (x - m)))', ['A', 'k', 'm'], 'LOGISTIC'],
    ['gompertz', 'curve', 'y = A * exp(-exp(-k * (x - m)))', ['A', 'k', 'm'], 'GOMPERTZ'],
    ['linear', 'line', 'y = a + b * x', ['a', 'b'], null],
    ['quadratic', 'line', 'y = a + b * x + c * x^2', ['a', 'b', 'c'], null],
    ['cubic', 'line', 'y = a + b * x + c * x^2 + d * x^3', ['a', 'b', 'c', 'd'], null],
  ];
  const ENTRIES = RAW.map(([id, group, line, params, model]) => Object.freeze({ id, group, name: NAMES[id], line, params: Object.freeze(params.slice()), model }));
  const BY_ID = new Map(ENTRIES.map(e => [e.id, e])), BY_MODEL = new Map(ENTRIES.filter(e => e.model).map(e => [e.model, e]));
  const copy = e => ({ id: e.id, group: e.group, name: e.name, line: e.line, params: e.params.slice(), model: e.model });

  const WORDS = {
    model: 'We have no ready-made equation for this curve.',
    fit: 'This fit has no values to put into the equation.',
    value: 'The value of "{0}" is missing or is not a number.',
    digits: 'The number of significant digits is a whole number from 1 to 12.',
    failed: 'This equation could not be written.',
  };
  const say = (code, a) => WORDS[code].replace('{0}', a === undefined ? '' : a);
  const stop = (code, a) => Object.assign(new Error(say(code, a)), { plain: true, code });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const DIGITS = 3;

  /* A number at `digits` significant digits, as text the reader takes: 0.336, 101, 2.10, 1.23e-5, 4.50e+6.
     Trailing zeros that are significant stay (2.10). Outside 0.0001 to 1 000 000 the power of ten is written. */
  function rounded(v, digits) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    const d = digits === undefined ? DIGITS : digits;
    if (!Number.isInteger(d) || d < 1 || d > 12) throw stop('digits');
    if (v === 0) return '0';
    const r = Number(v.toPrecision(d)), a = Math.abs(r);
    if (a < 1e-4 || a >= 1e6) return r.toExponential(d - 1);
    const s = r.toPrecision(d);
    return /e/.test(s) ? String(r) : s;   // 1234.5 at 3 digits: toPrecision gives 1.23e+3, written 1230
  }

  /* The equation of a fitted curve. model: a name in the engine's MODELS ('LL4', 'MM', ...). fit: the result of
     the engine's fit (its `estimates`), or { name: value }. options: { digits (default 3), y, x (names to write for
     y and x), units (of y) }. Every parameter of the curve must have a finite value. */
  function fitted(model, fit, options) {
    try {
      if (typeof F.equation !== 'function' || typeof F.equation.read !== 'function') throw stop('failed');
      const entry = typeof model === 'string' && BY_MODEL.has(model) ? BY_MODEL.get(model) : null;
      if (!entry) throw stop('model');
      const est = isObj(fit) && isObj(fit.estimates) ? fit.estimates : fit;
      if (!isObj(est)) throw stop('fit');
      const o = isObj(options) ? options : {}, values = {};
      for (const p of entry.params) {
        const s = own(est, p) ? rounded(est[p], o.digits) : null;
        if (s === null) throw stop('value', p);
        values[p] = s;
      }
      const base = F.equation.read(entry.line);
      if (!base.ok) throw stop('failed');
      const swap = n => {
        if (n.t === 'col') return own(values, n.name) ? { t: 'num', v: values[n.name] } : n.name === 'x' && typeof o.x === 'string' && o.x.trim() ? { t: 'col', name: o.x } : n;
        const out = { t: n.t };
        for (const k of Object.keys(n)) { if (k === 't') continue; const v = n[k]; out[k] = Array.isArray(v) ? v.map(swap) : isObj(v) ? swap(v) : v; }
        return out;
      };
      const desc = { name: typeof o.y === 'string' && o.y.trim() ? o.y : base.name, units: typeof o.units === 'string' ? o.units : '', expr: swap(base.expr) };
      const drawn = F.equation(desc);
      if (!drawn.ok) return { ok: false, reason: drawn.reason, message: drawn.message };
      return { ok: true, line: drawn.text, values, entry: copy(entry) };
    } catch (e) {
      const known = e && e.plain === true;
      return { ok: false, reason: known ? e.code : 'failed', message: known ? e.message : say('failed') };
    }
  }

  F.equationLibrary = {
    list: () => ENTRIES.map(copy),
    get: id => (typeof id === 'string' && BY_ID.has(id) ? copy(BY_ID.get(id)) : null),
    forModel: model => (typeof model === 'string' && BY_MODEL.has(model) ? copy(BY_MODEL.get(model)) : null),
    fitted, rounded: (v, digits) => { try { return rounded(v, digits); } catch (e) { return null; } },
    GROUPS: GROUPS.slice(), GROUP_NAMES, NAMES, WORDS, DIGITS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
