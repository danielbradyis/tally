// Tally engine, results: on-farm trials, treatments compared across farms with farms random (catalogue row 7.20, batch 20).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the model of Piepho, Richter, Spilke, Hartung, Kunick and Thöle (2011,
// Statistical aspects of on-farm experimentation, Crop Pasture Sci 62:721-735): y_ijk = mu + tau_i + f_j + (tau f)_ij + e_ijk,
// farms f_j ~ N(0, s2_f), treatment-by-farm (tau f)_ij ~ N(0, s2_tf), plots e ~ N(0, s2_e); fitted by REML (engine/mixed),
// treatment contrasts with Kenward-Roger df.
//
//   createOnFarm({ mixed, dist }).onFarm({ y, treatment, farm }, { control, better, level })
// Each treatment is compared with the control (option control, default the first sorted level): estimate d, SE, df, interval,
// P. When some farm has a treatment more than once the model has both farm and treatment-by-farm variances; with one plot per
// farm and treatment the interaction cannot be told from plot error, the model is y ~ treatment + (1 | farm) and its residual
// is the heterogeneity (heterogeneity: 'includes_plot_error'). The variance of the effect on one farm about d is
// s2_D = 2 s2_tf (or 2 s2_e). For a new farm:
//   prediction interval d +- t_df sqrt(SE^2 + s2_D) (Piepho et al. 2011, section "prediction"; df the Kenward-Roger df of the
//   mean contrast, an approximation for the prediction when farms are replicated: predictive_df 'kr_of_mean_contrast_approximate'),
//   probability of a positive response Phi(d / s_D) (plug-in) and the predictive probability T_df(d / sqrt(SE^2 + s2_D)),
//   positive meaning higher than the control, or lower with better: 'lower'.
// Per farm: the observed difference of means, where the farm has both, and the shrunken farm effect d + u_ij - u_cj (BLUPs).
// With two treatments and one plot each per farm the numbers equal the paired analysis of the farm differences.
// Refusals { ok: false, analysis: 'on_farm_trial', reason }: values_missing, lengths_differ, missing_values, values_not_numbers,
// bad_label, labels_tie_by_rounding, too_few_treatments, too_few_farms (fewer than 3), farm_with_one_row, bad_control,
// bad_better, bad_level, no_spread, exact_fit, model_not_fitted, df_not_available, variance_not_identified (engine/mixed reasons in
// this module's codes), too_large (above 1e5 rows, 50 treatments or 2000 farms),
// too_much_work, fit_failed (a fault caught).
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { isConstant, ssIsZero, rssIsZero, sumSquares } from './zerotest.mjs';
import { labels, blank, engineRefusal } from './sb20kit.mjs';

const ID = 'on_farm_trial';
export function createOnFarm({ mixed, dist }) {
  function onFarm(input, options = {}) {
    try {
      const q = plain(input) ? input : {}, o = plain(options) ? options : {};
      const level = o.level === undefined ? 0.95 : o.level;
      if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
      const better = o.better === undefined ? 'higher' : o.better;
      if (better !== 'higher' && better !== 'lower') return refuse(ID, 'bad_better');
      if (!isList(q.y)) return refuse(ID, 'values_missing', { field: 'y' });
      const y = Array.from(q.y), n = y.length;
      if (!n) return refuse(ID, 'values_missing', { field: 'y' });
      if (n > 1e5) return refuse(ID, 'too_large', { what: 'rows', max: 1e5 });
      if (y.some(blank)) return refuse(ID, 'missing_values', { field: 'y' });
      if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { field: 'y' });
      const T = labels(q.treatment, n); if (T.reason) return refuse(ID, T.reason, { field: 'treatment' });
      const Fm = labels(q.farm, n); if (Fm.reason) return refuse(ID, Fm.reason, { field: 'farm' });
      const nt = T.levels.length, nf = Fm.levels.length;
      if (nt < 2) return refuse(ID, 'too_few_treatments');
      if (nt > 50) return refuse(ID, 'too_large', { what: 'treatments', max: 50 });
      if (nf < 3) return refuse(ID, 'too_few_farms', { min: 3 });
      if (nf > 2000) return refuse(ID, 'too_large', { what: 'farms', max: 2000 });
      if (Fm.counts.some(c => c < 2)) return refuse(ID, 'farm_with_one_row');
      const ctl = o.control === undefined ? 0 : T.levels.indexOf(String(o.control));
      if (ctl < 0) return refuse(ID, 'bad_control');
      if (isConstant(y)) return refuse(ID, 'no_spread');
      let mu = 0; for (const v of y) mu += v; mu /= n; let tss = 0; for (const v of y) tss += (v - mu) ** 2;
      if (ssIsZero(tss, y)) return refuse(ID, 'no_spread');
      // cells farm x treatment
      const cell = new Map(); for (let i = 0; i < n; i++) { const k = Fm.codes[i] * nt + T.codes[i]; cell.set(k, (cell.get(k) || 0) + 1); }
      const replicated = [...cell.values()].some(c => c > 1);
      const ncell = cell.size;
      const withInteraction = replicated && ncell < n;
      // work: dense or block REML on farm (and farm x treatment) levels
      const qz = nf + (withInteraction ? ncell : 0);
      if (n * (nt + 2) ** 2 * 60 + (withInteraction ? qz ** 3 / 3 * 60 : 0) > 2.5e9) return refuse(ID, 'too_much_work');
      const order = [T.levels[ctl], ...T.levels.filter((_, i) => i !== ctl)];
      const cols = { y, t: Array.from(T.codes, c => T.levels[c]), f: Array.from(Fm.codes, c => Fm.levels[c]) };
      const model = { response: 'y', terms: ['t'], factors: { t: order }, random: withInteraction ? [{ group: 'f' }, { group: ['f', 't'] }] : [{ group: 'f' }] };
      const fit = mixed.fit(model, cols);
      if (!fit.ok) { const e = engineRefusal(fit.reason); return refuse(ID, e.reason, { engineReason: e.engineReason }); }
      let rss = 0; for (const r of fit.residuals) rss += r * r;
      if (rssIsZero(rss, tss, sumSquares(y))) return refuse(ID, 'exact_fit');
      const s2f = fit.varcomp[0].cov[0][0], s2tf = withInteraction ? fit.varcomp[1].cov[0][0] : null, s2e = fit.sigma2;
      const s2D = 2 * (withInteraction ? s2tf : s2e);
      const re = mixed.ranef(fit), tfVals = withInteraction ? re[1] : null;
      // engine/mixed numbers the farm x treatment levels in order of first appearance in the rows; they are looked up by that
      // index, never by the display label 'farm:trt' (farms 'a:b' with 'c' and 'a' with 'b:c' share one label)
      const tfAt = new Map();
      if (tfVals) for (let i = 0; i < n; i++) { const k = Fm.codes[i] * nt + T.codes[i]; if (!tfAt.has(k)) tfAt.set(k, tfAt.size); }
      if (tfVals && tfVals.values.length !== tfAt.size) return refuse(ID, 'model_not_fitted', { engineReason: 'level_count_mismatch' });
      const tfKey = (j, ti) => {
        if (!tfVals) return 0;
        const at = tfAt.get(j * nt + ti);
        return at === undefined ? null : tfVals.values[at][0];
      };
      const sgn = better === 'higher' ? 1 : -1;
      // cell means
      const sum = new Float64Array(nf * nt), cnt = new Int32Array(nf * nt);
      for (let i = 0; i < n; i++) { sum[Fm.codes[i] * nt + T.codes[i]] += y[i]; cnt[Fm.codes[i] * nt + T.codes[i]]++; }
      const effects = [];
      for (let a = 1; a < order.length; a++) {
        const name = order[a], ti = T.levels.indexOf(name), row = fit.tests[a];
        if (!row || !row.ok) { const e = engineRefusal(row ? row.reason : 'no_test'); return refuse(ID, e.reason, { engineReason: e.engineReason }); }
        const d = row.estimate, se = row.se, df = row.df, tq = dist.tInv(1 - (1 - level) / 2, df);
        const sp = Math.sqrt(se * se + s2D), sD = Math.sqrt(s2D);
        const tpred = sgn * d / sp;
        const predictive = tpred >= 0 ? 1 - dist.tTwoSided(tpred, df) / 2 : dist.tTwoSided(tpred, df) / 2;
        const plug = sD > 0 ? dist.normSf(-sgn * d / sD) : null;
        const farms = Fm.levels.map((fl, j) => {
          const c1 = cnt[j * nt + ti], c0 = cnt[j * nt + ctl];
          const obs = c1 && c0 ? sum[j * nt + ti] / c1 - sum[j * nt + ctl] / c0 : null;
          const u1 = tfKey(j, ti), u0 = tfKey(j, ctl);
          const shr = u1 === null || u0 === null ? null : d + u1 - u0;
          return { farm: fl, observed: obs, predicted: shr, plots: [c0, c1] };
        });
        effects.push({ treatment: name, versus: order[0], estimate: d, se, df, ci: [d - tq * se, d + tq * se], t: d / se, p: row.p, method: row.method,
          heterogeneityVariance: s2D, predictionInterval: [d - tq * sp, d + tq * sp], probabilityPositive: plug, predictiveProbability: predictive,
          predictive_df: withInteraction ? 'kr_of_mean_contrast_approximate' : null, farms });
      }
      return { ok: true, analysis: ID, n, farms: nf, treatments: order, control: order[0], better, level,
        model: withInteraction ? 'farm_and_treatment_by_farm_random' : 'farm_random', heterogeneity: withInteraction ? 'treatment_by_farm' : 'includes_plot_error',
        variances: { farm: s2f, treatmentByFarm: s2tf, residual: s2e }, singular: !!fit.singular, method: 'reml',
        effects, citation: 'piepho_2011_crop_pasture_sci_62_721' };
    } catch (e) { return refuse(ID, 'fit_failed'); }
  }
  return { onFarm };
}
