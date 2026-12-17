"""Reference values for job M of the session tester (12 November 2026). Writes test/fixtures/jobm-refs.json.
None of it uses Tally's code:
  1. the factor of the one-sided upper 80% confidence limit of an SD, sqrt(k / chi2_0.20(k)) (SciPy);
  2. power counted in the stated direction only, which equals the one-sided test at 0.025 (statsmodels TTestIndPower,
     alternative 'larger', alpha 0.025);
  3. "could fewer do": the power of Welch's (Student's) two-sample t test at each n a side, at the upper 80% limit of
     the SD (statsmodels), so the smallest n reaching 80% is known;
  4. the sexes split by their spreads (Neyman): a NumPy simulation with the analysis written here (cell means, one
     variance per sex pooled over the sides, Satterthwaite df), at each total a side;
  5. the screen "What your study can show" of the walk mice-m (SciPy noncentral t).
Run: python3 -I tools/session-tester/test/make_jobm_refs.py (from tally/). MIT License, Copyright (c) 2026 Daniel Brady."""
import json, math, pathlib
import numpy as np, scipy, scipy.stats as ss, statsmodels
from statsmodels.stats.power import TTestIndPower

here = pathlib.Path(__file__).parent
out = {'tool': f'SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}, NumPy {np.__version__}'}
ucl = lambda k: math.sqrt(k / ss.chi2.ppf(0.20, k))
out['ucl'] = {str(k): ucl(k) for k in (1, 2, 3, 4, 5, 8, 9, 18, 29, 99)}
P = TTestIndPower()
out['onesided'] = [{'n': n, 'd': d, 'power': float(P.power(d, nobs1=n, alpha=0.025, alternative='larger'))} for n, d in ((20, 1.0), (12, 1.2), (30, 0.5))]
# 3. Welch case of the JS test: delta 4, SD 4 found from 10 (k = 9), so the SD planned is 4 x ucl(9)
sd_lead = 4 * ucl(9)
out['fewer'] = {'sdLead': sd_lead, 'power': {str(n): float(P.power(4 / sd_lead, nobs1=n, alpha=0.05)) for n in range(20, 36)}}
# 4. Neyman: SD 3 as the average of the two sexes' variances, females 1.73 times the males' spread; delta 3 on side B.
r = 1.73; lo = math.sqrt(2 / (1 + r * r)); sf, sm = 3 * r * lo, 3 * lo
def sat(parts, dfs): return sum(parts) ** 2 / sum(p * p / d for p, d in zip(parts, dfs))
def power_split(m, runs, rng):
    nf = min(m - 3, max(3, round(m * sf / (sf + sm)))); nm = m - nf
    hits = 0
    for _ in range(runs):
        cells = [[rng.normal(0, sf, nf), rng.normal(0, sm, nm)], [rng.normal(3, sf, nf), rng.normal(3, sm, nm)]]
        v, dd = [], []
        for j in (0, 1):
            res = np.concatenate([cells[i][j] - cells[i][j].mean() for i in (0, 1)]); dd.append(len(res) - 2); v.append((res ** 2).sum() / dd[-1])
        nn = (nf, nm)
        parts = [0.25 * v[j] * 2 / nn[j] for j in (0, 1)]
        est = 0.5 * sum(cells[1][j].mean() - cells[0][j].mean() for j in (0, 1))
        p = 2 * ss.t.sf(abs(est / math.sqrt(sum(parts))), sat(parts, dd))
        hits += p < 0.05 and est > 0
    return {'nf': nf, 'nm': nm, 'power': hits / runs}
rng = np.random.default_rng(20261112)
out['neyman'] = {'sd': [sf, sm], 'runs': 20000, 'byM': {str(m): power_split(m, 20000, rng) for m in range(11, 19)}}
# 5. mice-m screen: 6 cages a side of 4, SD 0.6 x sqrt(10) found from 10 (k = 9), upper limit; ICC 0.2, link 0.5 between
# start and end of one mouse; the cage part is in both readings, so on cage means the variance is vs = icc + (1 - icc) / per
# and the covariance of start and end is cv = icc + rho (1 - icc) / per; the end given the start has variance vs - cv^2 / vs
# (bivariate normal). delta 2 g; two-sided 5%, noncentral t with df 2k - 3 (ANCOVA on cage means).
icc, rho, per = 0.2, 0.5, 4; vs = icc + (1 - icc) / per; cv = icc + rho * (1 - icc) / per
sd = 0.6 * math.sqrt(10) * ucl(9); f = math.sqrt(vs - cv * cv / vs); k = 6; df = 2 * k - 3
f *= math.sqrt(1 + 1 / (2 * k - 4))  # random covariate: E[1 + dx^2 / SSx] relative = 1 + 1 / (N - 4), since E[1 / chi2(N - 2)] = 1 / (N - 4)
nc = 2 / (sd * f) * math.sqrt(k / 2); c = ss.t.ppf(0.975, df)
out['screen'] = {'power': float(ss.nct.sf(c, df, nc) + ss.nct.cdf(-c, df, nc)), 'sd': sd}
(here / 'fixtures' / 'jobm-refs.json').write_text(json.dumps(out, indent=1) + '\n')
print(json.dumps({k: out[k] for k in ('ucl', 'onesided', 'screen')}, indent=1)); print({m: v['power'] for m, v in out['neyman']['byM'].items()})
