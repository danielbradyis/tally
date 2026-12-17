// Short-run charts, catalogue 22.23. Montgomery, Introduction to Statistical Quality Control, short production runs
// (deviation from nominal and standardised charts). One individuals series in time order; `products[i]` names the
// product of reading i; each product has a nominal (target) value and, for the standardised chart, a sigma.
//   deviation chart: d_i = x_i - T_p, then the ordinary I-MR chart of the d_i (one sigma for all products: use it only
//                    when the products share a spread; `sigmaByProduct` in the result lets the caller check that)
//   Z-MR chart:      z_i = (x_i - T_p) / s_p; Z limits 0 +/- 3; MR chart of consecutive z with centre d2(2),
//                    UCL d2(2) + 3 d3(2) (limits for known sigma, since each z has unit sd when s_p is true)
// Nominal default: the product's own mean. Sigma default: the product's own MR-bar / d2(2), moving ranges taken between
// successive readings of that product (so a product needs 3 readings; `provisional` is true below 20 readings of
// any product). Phase I only; bad input gives { error }; no screen words.
export function createShortRun({ charts, constants }) {
  const err = code => ({ error: code });
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const prep = (x, products, nominals) => {
    if (!Array.isArray(x) || x.length < 3 || !x.every(Number.isFinite) || !Array.isArray(products) || products.length !== x.length) return null;
    const names = [...new Set(products)], by = {};
    for (const p of names) by[p] = [];
    x.forEach((v, i) => by[products[i]].push(v));
    if (nominals && !names.every(p => Number.isFinite(nominals[p]))) return null;
    return { names, by };
  };
  const sigmaOf = v => mean(v.slice(1).map((a, i) => Math.abs(a - v[i]))) / constants.d2(2);

  function deviation(x, products, nominals = null) {
    const g = prep(x, products, nominals);
    if (!g) return err('input_invalid');
    const T = nominals ?? Object.fromEntries(g.names.map(p => [p, mean(g.by[p])]));
    const d = x.map((v, i) => v - T[products[i]]);
    const chart = charts.imr(d);
    if (chart.error) return chart;
    const sigmaByProduct = Object.fromEntries(g.names.filter(p => g.by[p].length >= 3).map(p => [p, sigmaOf(g.by[p])]));
    return { ...chart, nominals: T, nominalSource: nominals ? 'given' : 'product mean', deviations: d, sigmaByProduct };
  }

  function standardised(x, products, nominals = null, sigmas = null) {
    const g = prep(x, products, nominals);
    if (!g) return err('input_invalid');
    if (sigmas && !g.names.every(p => Number.isFinite(sigmas[p]) && sigmas[p] > 0)) return err('input_invalid');
    if (!sigmas && g.names.some(p => g.by[p].length < 3)) return err('too_few_readings_for_sigma');
    const T = nominals ?? Object.fromEntries(g.names.map(p => [p, mean(g.by[p])]));
    const S = sigmas ?? Object.fromEntries(g.names.map(p => [p, sigmaOf(g.by[p])]));
    if (g.names.some(p => !(S[p] > 0))) return err('sigma_zero');
    const z = x.map((v, i) => (v - T[products[i]]) / S[products[i]]);
    const mr = z.slice(1).map((v, i) => Math.abs(v - z[i])), d2 = constants.d2(2), d3 = constants.d3(2);
    return {
      phase: 'I', nominals: T, sigmas: S, nominalSource: nominals ? 'given' : 'product mean', sigmaSource: sigmas ? 'given' : 'MR-bar/d2 within product',
      provisional: g.names.some(p => g.by[p].length < 20),
      z: { values: z, center: 0, lcl: -3, ucl: 3 },
      movingRange: { values: mr, center: d2, lcl: 0, ucl: d2 + 3 * d3 },
    };
  }
  return { deviation, standardised };
}
