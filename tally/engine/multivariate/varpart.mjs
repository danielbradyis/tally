// Tally variation partitioning of a response by two explanatory sets into the fractions
// [a], [b], [c], [d] with adjusted R2 (STATS-LIST 18.7). Plain JavaScript, no page, no dependency.
//
// Written from formulas only:
//   Borcard, Legendre and Drapeau (1992) Ecology 73:1045 (the fractions from three RDAs).
//   Peres-Neto, Legendre, Dray and Borcard (2006) Ecology 87:2614 (fractions from adjusted R2:
//     R2adj = 1 - (1 - R2)(n - 1) / (n - 1 - m), m the rank of the explanatory set; [a+b],
//     [b+c], [a+b+c] from RDA on X1, X2, both; [a] = [a+b+c] - [b+c], [c] = [a+b+c] - [a+b],
//     [b] = [a+b] + [b+c] - [a+b+c], [d] = 1 - [a+b+c]; [b] is not testable).
// The response is a table Y (RDA of ./constrained.mjs) or a distance matrix D (db-RDA of
// ./dbrda.mjs: principal coordinates with a correction for negative eigenvalues). The tests of
// [a+b], [b+c], [a+b+c], [a] (X1 given X2) and [c] (X2 given X1) are those of the existing rda.
// Reference (26 Nov 2026): NumPy hand computation only (weak reference; no independent package).
//
// Usage: const vp = createVarpart({ la, dist }); vp.varpart({ Y } or { D }, [terms1, terms2], data, options)
// Bad input is refused with a TypeError that starts 'varpart: '.

import { createConstrained } from './constrained.mjs';
import { createDbrda, checkUnits, DBRDA_REFERENCE } from './dbrda.mjs';

const bad = message => { throw new TypeError('varpart: ' + message); };

export function createVarpart({ la, dist } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createVarpart needs the linear algebra module (loadLinalg)');
  const co = createConstrained({ la, dist }), db = createDbrda({ la, dist });
  const adjusted = (r2, n, m) => 1 - (1 - r2) * (n - 1) / (n - 1 - m);

  /**
   * response: { Y } (n by p table) or { D } (n by n distances). sets: [terms of X1, terms of X2],
   * each a non-empty list of term names read from data (as ../lm; options.factors as rda's
   * model.factors). options: scale (Y only), correction (D only, as pcoa), unit (one label per
   * row; a repeated unit is refused), permutations (default 9,999; 0 skips the tests), seed
   * (default 1), strata, permutationMatrix.
   * Returns { method, n, kind ('rda' or 'dbrda'), correction (D), fits: { ab, bc, abc } each
   * { R2, adjR2, df (rank m), test }, fractions: { a, b, c, d } (adjusted R2; may be negative,
   * read as 0), raw: { a, b, c, d } (unadjusted R2), tests: { ab, bc, abc, a, c } each { F, df,
   * dfResidual, p, pF, permutations, seed }, label, reference, warnings ('negative_fraction',
   * 'negative_eigenvalues_corrected_lingoes') }. Refused: a set empty or sharing a term with the
   * other, too few rows for the adjusted R2 (n - 1 - m must be positive), and every input rda
   * or pcoa refuses.
   */
  function varpart(response, sets, data, options = {}) {
    if (options == null || typeof options !== 'object') bad('options must be an object');
    if (response == null || typeof response !== 'object' || (response.Y == null) === (response.D == null)) bad('give the response as { Y } (a table) or { D } (a distance matrix), one of the two');
    if (!Array.isArray(sets) || sets.length !== 2 || !sets.every(s => Array.isArray(s) && s.length > 0 && s.every(t => typeof t === 'string' && t.trim() !== ''))) bad('sets must be two non-empty lists of term names');
    const [t1, t2] = sets;
    const shared = t1.filter(t => t2.includes(t));
    if (shared.length) bad('the term ' + shared[0] + ' is in both sets; each term belongs to one set');
    const isD = response.D != null;
    if (isD && options.scale) bad('scale applies to a table Y, not to distances');
    if (!isD && options.correction !== undefined) bad('correction applies to distances D, not to a table Y');
    const { unit, correction, scale, factors, ...perm } = options;
    const warnings = [];
    let Y, kind = 'rda', pc = null;
    try {
      if (isD) {
        pc = db.pcoa(response.D, { correction });
        Y = pc.points; kind = 'dbrda';
        warnings.push(...pc.warnings);
      } else Y = response.Y;
    } catch (e) { return bad(e.message.replace(/^dbrda: /, '')); }
    if (!Array.isArray(Y)) bad('Y must be a table of numbers');
    const n = Y.length;
    try { checkUnits(unit, n, 'varpart'); } catch (e) { return bad(e.message.replace(/^dbrda: varpart: /, '')); }
    const run = (terms, conditions, opts) => {
      try { return co.rda(Y, { terms, conditions, factors }, data, { scale: !!scale, ...opts }); }
      catch (e) { return bad(e.message.replace(/^constrained: (rda: )?/, '')); }
    };
    const fit = terms => {
      const r = run(terms, undefined, perm), m = r.rank.constraints, R2 = r.constrained / r.total;
      if (!(n - 1 - m > 0)) bad('too few rows (' + n + ') for ' + m + ' explanatory columns: the adjusted R2 needs n - 1 - m above 0');
      return { R2, adjR2: adjusted(R2, n, m), df: m, test: r.test };
    };
    const ab = fit(t1), bc = fit(t2), abc = fit(t1.concat(t2));
    const fractions = { a: abc.adjR2 - bc.adjR2, b: ab.adjR2 + bc.adjR2 - abc.adjR2, c: abc.adjR2 - ab.adjR2, d: 1 - abc.adjR2 };
    const raw = { a: abc.R2 - bc.R2, b: ab.R2 + bc.R2 - abc.R2, c: abc.R2 - ab.R2, d: 1 - abc.R2 };
    if (Object.values(fractions).some(v => v < 0)) warnings.push('negative_fraction');
    const pick = t => ({ F: t.F, df: t.df, dfResidual: t.dfResidual, p: t.p, pF: t.pF, permutations: t.permutations, seed: t.seed });
    const partialTest = (terms, cond) => {
      const r = run(terms, cond, perm);
      return pick(r.test);
    };
    const tests = { ab: pick(ab.test), bc: pick(bc.test), abc: pick(abc.test), a: partialTest(t1, t2), c: partialTest(t2, t1) };
    const B = tests.abc.permutations;
    const method = 'Variation partitioning (Borcard et al. 1992; adjusted R2, Peres-Neto et al. 2006) by ' + (isD ? 'db-RDA, ' + pc.label : 'RDA');
    return {
      method, n, kind, correction: pc ? pc.correction : null,
      fits: { ab, bc, abc }, fractions, raw, tests, warnings,
      label: method + (B ? '; permutation tests, ' + B + ' permutations' + (tests.abc.seed != null ? ', seed ' + tests.abc.seed : '') : ''),
      reference: isD ? DBRDA_REFERENCE : 'checked against a NumPy hand computation only (weak reference: no independent package)',
    };
  }

  return Object.freeze({ varpart });
}
