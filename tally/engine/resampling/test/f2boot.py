# Independent reference for f2boot.mjs (NumPy / SciPy; no shared code). Remakes refs-f2boot.json:
#   python3 f2boot.py <indices.json>   (run in test/; indices.json is written by test/f2boot-dump.mjs)
# The resample row numbers come from the engine's generator (no Python xoshiro); everything after them
# (f2 of every resample, expected and bias-corrected f2, pooled jackknife acceleration, z0, BCa levels,
# the (R + 1)p order-statistic rule of Davison and Hinkley eq. 5.8) is recomputed here. SciPy's own BCa
# (scipy.stats.bootstrap, multi-sample, fed the same resamples; its jackknife is per sample, its z0 mid-rank
# and its quantile rule another) is only an approximate cross-check of the lower limits.
import json, sys, numpy as np
from scipy.stats import norm, bootstrap
data = json.load(open('f2-data.json')); idx = json.load(open(sys.argv[1]))
def f2(mr, mt): return 50 * np.log10(100 / np.sqrt(1 + np.mean((mr - mt) ** 2)))
def oq(s, p):  # D&H eq. 5.8
    R = len(s); pos = (R + 1) * p; k = int(np.floor(pos))
    if abs(pos - round(pos)) < 1e-9 * pos: return s[int(round(pos)) - 1]
    if k < 1: return s[0]
    if k >= R: return s[-1]
    zl, zu, zp = norm.ppf(k / (R + 1)), norm.ppf((k + 1) / (R + 1)), norm.ppf(p)
    return s[k - 1] + (zp - zl) / (zu - zl) * (s[k] - s[k - 1])
out = {'source': 'test/f2boot.py, NumPy ' + np.__version__ + ', SciPy ' + __import__('scipy').__version__, 'R': 10000, 'seed': 7, 'level': 0.90, 'cases': {}}
for cid, c in data['cases'].items():
    ref, tst = np.array(c['ref']), np.array(c['test']); nR, nT = len(ref), len(tst)
    mr, mt = ref.mean(0), tst.mean(0); P = ref.shape[1]
    if c['truncateAt85']:
        hit = np.where((mr >= 85) & (mt >= 85))[0]
        if len(hit): P = hit[0] + 1
    assert P == idx[cid]['P']
    rows = np.vstack([ref, tst])[:, :P]
    t0 = f2(mr[:P], mt[:P])
    I = np.array(idx[cid]['idx'])
    t = np.array([f2(rows[i[i < nR]].mean(0), rows[i[i >= nR]].mean(0)) for i in I])
    jk = np.array([f2(np.delete(rows, k, 0)[: nR - (k < nR)].mean(0), np.delete(rows, k, 0)[nR - (k < nR):].mean(0)) for k in range(nR + nT)])
    d = jk.mean() - jk; a = (d ** 3).sum() / (6 * (d ** 2).sum() ** 1.5)
    s = np.sort(t); z0 = norm.ppf((t < t0).mean()); al = 0.10
    lv = [norm.cdf(z0 + (z0 + z) / (1 - a * (z0 + z))) for z in (norm.ppf(al / 2), norm.ppf(1 - al / 2))]
    sq = ((mr[:P] - mt[:P]) ** 2).sum(); vt = (ref[:, :P].var(0, ddof=1) / nR + tst[:, :P].var(0, ddof=1) / nT).sum()
    res = {'pointsUsed': int(P), 'f2': t0, 'f2Expected': 50 * np.log10(100 / np.sqrt(1 + (sq + vt) / P)),
           'f2BiasCorrected': (50 * np.log10(100 / np.sqrt(1 + (sq - vt) / P))) if sq > vt else None,
           'meanReplicates': t.mean(), 'se': t.std(ddof=1), 'percentile': [oq(s, al / 2), oq(s, 1 - al / 2)],
           'acceleration': a, 'z0': z0, 'bcaLevels': lv, 'bca': [oq(s, lv[0]), oq(s, lv[1])]}
    # SciPy's BCa on the same resamples (its own jackknife, z0 by mid-rank, its own quantile rule)
    class Prev: pass
    prev = Prev(); prev.bootstrap_distribution = t
    rr, tt = ref[:, :P], tst[:, :P]
    sp = bootstrap((np.arange(nR), np.arange(nT)), lambda i, j: f2(rr[i].mean(0), tt[j].mean(0)), vectorized=False, paired=False,
                   n_resamples=0, method='BCa', confidence_level=0.90, bootstrap_result=prev)
    res['scipyBca'] = [float(sp.confidence_interval.low), float(sp.confidence_interval.high)]
    out['cases'][cid] = res
    print(cid, P, round(t0, 4), res['percentile'], res['bca'], res['scipyBca'], a)
out = json.loads(json.dumps(out, default=float))
json.dump(out, open('refs-f2boot.json', 'w'), indent=1)
