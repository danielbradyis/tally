"""References for job 2c, one sex more variable (analyse.js twowayBySex, power.js sexSdOf). Run from tally/:
  python3 -I tools/session-tester/test/make_sexsd_refs.py
1. The analysis, from fixtures/sexsd-cases.json, by routes that are not Tally's code: statsmodels OLS y ~ side fitted
   to each sex alone (each sex's own spread, pooled across the sides) for the side and interaction contrasts; statsmodels
   WLS on the four cell means' dummies with weights 1 / s^2 of the sex and cov_type 'fixed scale' for every contrast;
   the Satterthwaite df written here from its textbook formula; p from SciPy's t.
2. The power, by a simulation with NumPy's own generator (PCG64) and the same analysis written here, for comparison
   with power.js within Monte Carlo error. Never shipped; the page does not use it."""
import json, math, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels
import statsmodels.api as sm, statsmodels.formula.api as smf
here = pathlib.Path(__file__).parent
cases = json.loads((here / 'fixtures' / 'sexsd-cases.json').read_text())
out = {'tool': f'SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}, NumPy {np.__version__}', 'cases': {}, 'power': []}

def satterthwaite(parts, dfs):
    return sum(parts) ** 2 / sum(p * p / d for p, d in zip(parts, dfs))

for name, c in cases.items():
    cells = c['cells']  # cells[side][sex]
    rows = [{'side': i, 'sex': j, 'y': y} for i in (0, 1) for j in (0, 1) for y in cells[i][j]]
    df = pd.DataFrame(rows)
    per = [smf.ols('y ~ side', data=df[df.sex == j]).fit() for j in (0, 1)]
    var = [f.scale for f in per]; dfs = [f.df_resid for f in per]
    d = [f.params['side'] for f in per]; se = [f.bse['side'] for f in per]
    side = {'est': 0.5 * (d[0] + d[1]), 'se': math.sqrt(0.25 * (se[0] ** 2 + se[1] ** 2)), 'df': satterthwaite([0.25 * se[0] ** 2, 0.25 * se[1] ** 2], dfs)}
    inter = {'est': d[0] - d[1], 'se': math.sqrt(se[0] ** 2 + se[1] ** 2), 'df': satterthwaite([se[0] ** 2, se[1] ** 2], dfs)}
    # WLS on the cell dummies, weights 1 / var of the sex: the contrasts' estimate and standard error by a second route
    X = np.zeros((len(df), 4)); X[np.arange(len(df)), (df.side * 2 + df.sex).to_numpy()] = 1
    w = 1 / np.array([var[s] for s in df.sex])
    fit = sm.WLS(df.y.to_numpy(), X, weights=w).fit(cov_type='fixed scale')
    def con(L, parts):
        t = fit.t_test(np.array([L]))
        return {'est': float(np.squeeze(t.effect)), 'se': float(np.squeeze(t.sd)), 'df': satterthwaite(parts, dfs)}
    n = [[len(cells[i][j]) for j in (0, 1)] for i in (0, 1)]
    # sex averaged over the sides: male minus female, each side weighted a half (cell order: side*2 + sex)
    sex = con([-0.5, 0.5, -0.5, 0.5], [0.25 * var[j] * (1 / n[0][j] + 1 / n[1][j]) for j in (0, 1)])
    side_w = con([-0.5, -0.5, 0.5, 0.5], [0.25 * var[j] * (1 / n[0][j] + 1 / n[1][j]) for j in (0, 1)])
    inter_w = con([-1, 1, 1, -1], [var[j] * (1 / n[0][j] + 1 / n[1][j]) for j in (0, 1)])
    for k in (side, inter, sex, side_w, inter_w):
        k['t'] = k['est'] / k['se']; k['p'] = float(2 * ss.t.sf(abs(k['t']), k['df']))
    # the interaction rule's estimates (Appendix B point 5): per-sex effects by OLS within each sex (own spread);
    # with the pooled spread, OLS on the four cell dummies and t_test of each contrast (interval and p from one fit)
    within = [{'est': float(f.params['side']), 'ci': [float(x) for x in f.conf_int().loc['side']], 'p': float(f.pvalues['side'])} for f in per]
    ols = sm.OLS(df.y.to_numpy(), X).fit()
    def pooled(L):
        t = ols.t_test(np.array([L])); ci = np.squeeze(t.conf_int())
        return {'est': float(np.squeeze(t.effect)), 'ci': [float(ci[0]), float(ci[1])], 'p': float(np.squeeze(t.pvalue))}
    pool = {'avg': pooled([-0.5, -0.5, 0.5, 0.5]), 'within': [pooled([-1, 0, 1, 0]), pooled([0, -1, 0, 1])], 'inter': pooled([-1, 1, 1, -1])}
    out['cases'][name] = {'within': within, 'pooled': pool, 'sd': [math.sqrt(v) for v in var], 'dfSex': dfs, 'side': side, 'inter': inter, 'sex': sex, 'side_wls': side_w, 'inter_wls': inter_w}

# 2. Power: n a side, sexes alternating over the whole dataset as dummy.js makes them (female first, side A then B), SD of each sex as given, no sex shift,
# effect delta on side B; the analysis written here (cell means, a variance per sex, Satterthwaite df).
rng = np.random.default_rng(20261112)
def per_sex_p(y, side, sex):
    m = [[y[(side == i) & (sex == j)].mean() for j in (0, 1)] for i in (0, 1)]
    nn = [[((side == i) & (sex == j)).sum() for j in (0, 1)] for i in (0, 1)]
    v, dd = [], []
    for j in (0, 1):
        r = np.concatenate([y[(side == i) & (sex == j)] - m[i][j] for i in (0, 1)])
        dd.append(len(r) - 2); v.append((r ** 2).sum() / dd[-1])
    parts = [0.25 * v[j] * (1 / nn[0][j] + 1 / nn[1][j]) for j in (0, 1)]
    est = 0.5 * ((m[1][0] - m[0][0]) + (m[1][1] - m[0][1])); s = math.sqrt(sum(parts))
    return 2 * ss.t.sf(abs(est / s), satterthwaite(parts, dd))
def pooled_p(y, side, sex):  # Type III side F of the two-way ANOVA (statsmodels formula, sum coding)
    d = pd.DataFrame({'y': y, 'side': side, 'sex': sex})
    f = smf.ols('y ~ C(side, Sum) * C(sex, Sum)', data=d).fit()
    return float(sm.stats.anova_lm(f, typ=3).loc['C(side, Sum)', 'PR(>F)'])
# Job X: the two results of sexsd-several.json as a family, one change enough: Holm across the two side p values
from statsmodels.stats.multitest import multipletests
ps = [out['cases'][k]['side']['p'] for k in ('several-r1', 'several-r2')]
out['several'] = {'p': ps, 'holm': [float(x) for x in multipletests(ps, method='holm')[1]]}
for n, sdf, sdm, delta, how, runs in [(8, 1, 1, 1.5, 'per-sex', 4000), (8, math.sqrt(2 / (1 + 1.73 ** 2)) * 1.73, math.sqrt(2 / (1 + 1.73 ** 2)), 1.5, 'per-sex', 4000),
                                      (8, 1.73, 1, 1.5, 'per-sex', 4000), (5, 1.73, 1, 0, 'pooled', 4000), (5, 1.73, 1, 0, 'per-sex', 4000)]:
    side = np.repeat([0, 1], n); sex = np.arange(2 * n) % 2  # 0 female, 1 male, as dummy.js alternates them
    sd = np.where(sex == 0, sdf, sdm); hits = 0
    for _ in range(runs):
        y = 30 + delta * side + 3 * sd * rng.standard_normal(2 * n)
        p = per_sex_p(y, side, sex) if how == 'per-sex' else pooled_p(y, side, sex)
        hits += p < 0.05
    pw = hits / runs
    out['power'].append({'n': n, 'sdFemale': sdf, 'sdMale': sdm, 'effect': delta, 'sd': 3, 'analysis': how, 'runs': runs, 'power': pw, 'se': math.sqrt(pw * (1 - pw) / runs)})
(here / 'fixtures' / 'sexsd-refs.json').write_text(json.dumps(out, indent=1) + '\n')
print('wrote sexsd-refs.json', len(out['cases']), 'cases', [(p['analysis'], p['power']) for p in out['power']])
