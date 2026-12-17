# Job K: power references for test/observed.test.mjs (statsmodels formulas, SciPy exact sums and NumPy simulations,
# never Tally's code). Run from tally/: python3 -I tools/session-tester/test/make_observed_power_refs.py
import json, os, math
import numpy as np, scipy, scipy.stats as ss, statsmodels
from statsmodels.stats.power import TTestPower
here = os.path.dirname(os.path.abspath(__file__)); rng = np.random.default_rng(20261112); R = 20000
refs = {}
# one-sample t: n 15, difference 1, SD 2; n 30 the same
for n in (15, 30): refs['onesample-%d' % n] = {'power': TTestPower().power(effect_size=0.5, nobs=n, alpha=0.05), 'se': 0}
# one-sample t on holder means: 6 holders of 4, ICC 0.2, SD 5, difference 3
sdh = 5 * math.sqrt(0.2 + 0.8 / 4); refs['onesample-holders'] = {'power': TTestPower().power(effect_size=3 / sdh, nobs=6, alpha=0.05), 'se': 0}
# paired t on holder means, both groups in each holder: 8 holders of 6 (3 a group), ICC 0.25, SD 4, difference 2
sdd = 4 * math.sqrt(2 * 0.75 / 3); refs['mixed-paired'] = {'power': TTestPower().power(effect_size=2 / sdd, nobs=8, alpha=0.05), 'se': 0}
# exact binomial: 60 against 0.75, true 0.85 and 0.65 (exact sums)
def binpow(n, p0, p1):
    return sum(ss.binom.pmf(k, n, p1) for k in range(n + 1) if ss.binomtest(k, n, p0).pvalue < 0.05)
refs['binomial-up'] = {'power': binpow(60, 0.75, 0.85), 'se': 0}; refs['binomial-down'] = {'power': binpow(60, 0.75, 0.65), 'se': 0}; refs['binomial-null'] = {'power': binpow(60, 0.75, 0.75), 'se': 0}
# Pearson at r 0.3 and 0.5, n 40 (NumPy simulation)
for r in (0.3, 0.5):
    x = rng.standard_normal((R, 40)); y = r * x + math.sqrt(1 - r * r) * rng.standard_normal((R, 40))
    xc = x - x.mean(1, keepdims=True); yc = y - y.mean(1, keepdims=True); rr = (xc * yc).sum(1) / np.sqrt((xc ** 2).sum(1) * (yc ** 2).sum(1))
    t = rr * np.sqrt(38 / (1 - rr ** 2)); p = 2 * ss.t.sf(np.abs(t), 38); pw = (p < 0.05).mean()
    refs['pearson-%g' % r] = {'power': pw, 'se': math.sqrt(pw * (1 - pw) / R)}
# chi-square goodness of fit: 9:3:3:1, n 160, first share moved up by 0.1 (others rescaled; Tally moves a share up
# unless that passes 0.95)
p0 = np.array([9, 3, 3, 1]) / 16; p1 = p0.copy(); t1 = p0[0] + 0.1; p1[1:] = p0[1:] * (1 - t1) / (1 - p0[0]); p1[0] = t1
obs = rng.multinomial(160, p1, size=R); e = 160 * p0; chi = ((obs - e) ** 2 / e).sum(1); pw = (ss.chi2.sf(chi, 3) < 0.05).mean()
refs['gof-first-up-0.1'] = {'power': pw, 'se': math.sqrt(pw * (1 - pw) / R)}
# Bland-Altman: the half-width of the 95% interval of a limit, in SDs of the differences (the formula stats.js uses)
for n in (10, 25): z = ss.norm.ppf(0.975); refs['ba-half-%d' % n] = {'half': ss.t.ppf(0.975, n - 1) * math.sqrt(1 / n + z * z / (2 * (n - 1)))}
# Fisher z: the correlation found 8 times in 10 at 40 pairs
refs['r80-40'] = {'r': math.tanh((ss.norm.ppf(0.975) + ss.norm.ppf(0.8)) / math.sqrt(37))}
json.dump({'made_by': 'test/make_observed_power_refs.py', 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'runs': R, 'refs': refs}, open(os.path.join(here, 'fixtures', 'observed-power-refs.json'), 'w'), indent=1)
print(json.dumps(refs, indent=0)[:900])
# Wilcoxon against a whole-number value (this re-codes the tester's generator, so it checks the test and the shift, not
# the generator's design; the science review checked that design with its own simulation, checks/log.md), scores 1 to 7 and value 4, SD 1.4, n 40 (the tester's symmetric generator
# written again here: distances rounded half away from zero, cut at 3 both ways; the shift by whole steps, one more step
# for the share of values given by its fraction; then the scale's ends). SciPy wilcoxon as Tally runs it.
def wil_power(shift, n=40, sd=1.4, R2=4000):
    hits = 0
    for _ in range(R2):
        x = sd * rng.standard_normal(n); d = np.sign(x) * np.minimum(3, np.floor(np.abs(x) + 0.5))
        b = math.floor(shift); up = (rng.random(n) < shift - b).astype(int) if shift > b else 0
        v = np.clip(4 + b + up + d, 1, 7); dd = v - 4; dd = dd[dd != 0]
        if len(dd) == 0: continue
        _, ties = np.unique(np.abs(dd), return_counts=True)
        method = 'exact' if (ties.max() == 1 and len(dd) <= 50) else ('approx' if len(dd) > 20 else ss.PermutationMethod(n_resamples=np.inf))
        p = ss.wilcoxon(dd, zero_method='wilcox', correction=True, method=method).pvalue if method == 'approx' else ss.wilcoxon(dd, method=method).pvalue
        hits += p < 0.05
    pw = hits / R2; return {'power': pw, 'se': math.sqrt(pw * (1 - pw) / R2)}
refs2 = json.load(open(os.path.join(here, 'fixtures', 'observed-power-refs.json')))
refs2['refs']['wilcoxon1-null'] = wil_power(0); refs2['refs']['wilcoxon1-0.5'] = wil_power(0.5)
json.dump(refs2, open(os.path.join(here, 'fixtures', 'observed-power-refs.json'), 'w'), indent=1)
print('wilcoxon', refs2['refs']['wilcoxon1-null'], refs2['refs']['wilcoxon1-0.5'])
