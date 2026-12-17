# Reference values for ../assoc.mjs roc (engine id roc): writes refs-roc.json beside this file.
# Run: python make_refs_roc.py   (needs numpy, scipy, scikit-learn; BSD licences; versions are stored in the file)
#
# AUC and ROC points: scikit-learn roc_auc_score and roc_curve(drop_intermediate=False).
# DeLong SE: written here from DeLong, DeLong and Clarke-Pearson (1988), the direct O(m n) kernel
#   psi(x, y) = 1 if x > y, 1/2 if x = y, 0 if x < y; V10_i = mean_j psi(x_i, y_j); V01_j = mean_i psi(x_i, y_j);
#   var = var(V10, ddof 1)/m + var(V01, ddof 1)/n.
#   (The engine uses the midrank route of Sun and Xu 2014: a different algorithm.) R pROC 1.18.5 gives the same SE:
#   checked in ../test/roc.test.mjs against refs-superiority.json (se_delong) and the stored pROC values of rocAuc.1.
# Interval: AUC -/+ z SE cut at 0 and 1, what R pROC ci.auc(method = "delong") reports. Wald z = (AUC - 0.5)/SE.
# Rank test: scipy.stats.mannwhitneyu(method="asymptotic", use_continuity=False).
# Cut-off: counts by numpy; Clopper-Pearson by scipy.stats.binomtest(...).proportion_ci(method="exact");
#   likelihood ratios with the log method (Simel, Samsa and Matchar 1991): exp(ln LR -/+ z sqrt(1/a - 1/A + 1/b - 1/B)).
import json, sys, os
import numpy as np, scipy, sklearn
from scipy import stats
from sklearn.metrics import roc_auc_score, roc_curve

Z = stats.norm.ppf(0.975)

def delong(pos, neg):
    x = np.asarray(pos, float)[:, None]; y = np.asarray(neg, float)[None, :]
    psi = (x > y) + 0.5 * (x == y)
    v10 = psi.mean(axis=1); v01 = psi.mean(axis=0)
    m, n = psi.shape
    s10 = v10.var(ddof=1) if m > 1 else float('nan'); s01 = v01.var(ddof=1) if n > 1 else float('nan')
    return psi.mean(), s10 / m + s01 / n

def cp(k, n):
    if n == 0: return None
    c = stats.binomtest(int(k), int(n)).proportion_ci(confidence_level=0.95, method='exact')
    return {'estimate': k / n, 'lo': float(c.low), 'hi': float(c.high)}

def lr(a, A, b, B):
    if a == 0 or b == 0: return None
    est = (a / A) / (b / B); se = np.sqrt(1 / a - 1 / A + 1 / b - 1 / B)
    return {'estimate': float(est), 'lo': float(np.exp(np.log(est) - Z * se)), 'hi': float(np.exp(np.log(est) + Z * se))}

def case(pos, neg, cutoffs, direction='higher'):
    pos = [float(v) for v in pos]; neg = [float(v) for v in neg]
    sg = 1.0 if direction == 'higher' else -1.0
    sp = sg * np.array(pos); sn = sg * np.array(neg)
    y = np.r_[np.ones(len(sp)), np.zeros(len(sn))]; s = np.r_[sp, sn]
    auc = float(roc_auc_score(y, s))
    auc_k, var = delong(sp, sn)
    assert abs(auc - auc_k) < 1e-12
    se = float(np.sqrt(var))
    out = {'pos': pos, 'neg': neg, 'direction': direction, 'auc': auc, 'se': se,
           'ci': [max(0.0, auc - Z * se), min(1.0, auc + Z * se)] if np.isfinite(se) else None}
    if np.isfinite(se) and se > 0:
        z = (auc - 0.5) / se; out['z'] = float(z); out['p'] = float(2 * stats.norm.sf(abs(z)))
    mw = stats.mannwhitneyu(sp, sn, alternative='two-sided', method='asymptotic', use_continuity=False)
    out['u'] = float(mw.statistic); out['rank_p'] = float(mw.pvalue)
    fpr, tpr, thr = roc_curve(y, s, drop_intermediate=False)
    out['fpr'] = [float(v) for v in fpr]; out['tpr'] = [float(v) for v in tpr]   # from (0, 0) to (1, 1)
    out['youden'] = float(np.max(tpr - fpr))
    out['cutoffs'] = []
    for c in cutoffs:
        tp = int(np.sum(sp >= sg * c)); fp = int(np.sum(sn >= sg * c)); fn = len(sp) - tp; tn = len(sn) - fp
        out['cutoffs'].append({'cutoff': float(c), 'tp': tp, 'fn': fn, 'fp': fp, 'tn': tn,
            'sensitivity': cp(tp, tp + fn), 'specificity': cp(tn, tn + fp), 'ppv': cp(tp, tp + fp), 'npv': cp(tn, tn + fn),
            'lr_positive': lr(tp, tp + fn, fp, fp + tn), 'lr_negative': lr(fn, tp + fn, tn, fp + tn)})
    return out

rng = np.random.default_rng(20261123)
r6 = lambda a: [round(float(v), 6) for v in a]
cases = {}
cases['no_ties_30_40'] = case(r6(rng.normal(1.0, 1.0, 30)), r6(rng.normal(0.0, 1.0, 40)), [0.5, 0.0, 1.5])
cases['ties_five_point_25_35'] = case(rng.integers(2, 6, 25).tolist(), rng.integers(1, 5, 35).tolist(), [3, 4, 1, 6])
cases['perfect_separation_5_6'] = case([7.1, 8.4, 6.9, 9.3, 7.7], [3.2, 4.8, 5.5, 2.1, 6.0, 4.1], [6.5, 7.0])
cases['below_half_20_25'] = case(r6(rng.normal(-0.8, 1.0, 20)), r6(rng.normal(0.0, 1.0, 25)), [-0.4])
cases['below_half_ties_12_15'] = case(rng.integers(0, 4, 12).tolist(), rng.integers(1, 6, 15).tolist(), [2])
cases['lower_points_to_positive_20_25'] = case(cases['below_half_20_25']['pos'], cases['below_half_20_25']['neg'], [-0.4], direction='lower')
cases['unbalanced_rounded_200_1000'] = case([round(float(v), 1) for v in rng.normal(0.6, 1.2, 200)], [round(float(v), 1) for v in rng.normal(0.0, 1.0, 1000)], [0.3, 1.0])
cases['small_2_3'] = case([4.0, 2.0], [1.0, 3.0, 0.5], [2.0])
cases['one_positive_1_6'] = case([2.5], [1.0, 3.0, 0.5, 2.0, 2.2, 1.7], [2.1])
# rocAuc.1 of tally/docs/research/2026-11-followup/reference-values.json (R pROC there: AUC 0.8783333, SE 0.05631377, CI 0.7679604 to 0.9887063)
cases['rocAuc1_15_20'] = case([0.92, 0.85, 0.78, 0.77, 0.74, 0.7, 0.66, 0.61, 0.58, 0.55, 0.52, 0.48, 0.45, 0.4, 0.33],
    [0.7, 0.62, 0.55, 0.51, 0.47, 0.44, 0.41, 0.38, 0.36, 0.33, 0.3, 0.28, 0.25, 0.22, 0.2, 0.18, 0.15, 0.12, 0.1, 0.06], [0.5])
# diagnostic.1 of the same file (TP 45, FN 5, FP 12, TN 88), as scores 1 and 0 with cut-off 1
cases['diagnostic1_table'] = case([1] * 45 + [0] * 5, [1] * 12 + [0] * 88, [1])

out = {'made': 'python make_refs_roc.py', 'python': sys.version.split()[0], 'numpy': np.__version__, 'scipy': scipy.__version__,
       'scikit-learn': sklearn.__version__, 'seed': 20261123, 'cases': cases}
def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list): return [clean(v) for v in o]
    if isinstance(o, float) and not np.isfinite(o): return None
    return o
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-roc.json'), 'w') as f:
    json.dump(clean(out), f, indent=1, allow_nan=False); f.write('\n')
for k, c in cases.items(): print(k, c['auc'], c['se'], c.get('p'), c['rank_p'])
