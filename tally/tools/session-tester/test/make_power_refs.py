"""Reference values for the session tester's power by simulation (plan step 6, 11 November 2026).
Writes test/fixtures/power-refs.json. Three independent routes, none of them Tally's code:
  1. statsmodels power classes (TTestIndPower, TTestPower, FTestAnovaPower): two groups, paired, several groups;
  2. SciPy's noncentral t: one value per holder (cage means), and the smallest difference found in 80 of 100;
  3. a simulation with NumPy's own generator (PCG64) and tests written here from the textbook formulas:
     Welch's t, Welch's ANOVA, holder means then Welch, and the analysis of covariance.
The cases are the group sizes of the checked table in
tally/docs/design/2026-11-11 Can and cannot show, ideal design (proposal).md, section 1.
Run from tally/:  python3 -I tools/session-tester/test/make_power_refs.py
Never shipped; the page does not use it."""
import json, math, pathlib
import numpy as np, scipy, scipy.stats as ss, statsmodels
from scipy.optimize import brentq
from statsmodels.stats.power import TTestIndPower, TTestPower, FTestAnovaPower
A = 0.05
out = {'tool': f'SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}, NumPy {np.__version__}', 'alpha': A, 'cases': []}

def nct_power(delta, df):
    tc = ss.t.ppf(1 - A / 2, df)
    low = float(ss.nct.cdf(-tc, df, delta))   # the wrong-direction tail: tiny, and SciPy gives NaN for it at a large delta
    return float(ss.nct.sf(tc, df, delta)) + (0.0 if math.isnan(low) else low)

# 1. statsmodels. table: the size the proposal's table gives for this effect and power (80 or 90).
for d, n, tab in [(0.8, 26, 80), (0.5, 64, 80), (0.8, 34, 90), (0.5, 86, 90)]:
    out['cases'].append({'design': 'two', 'd': d, 'n': n, 'table': tab, 'ref': float(TTestIndPower().power(d, nobs1=n, alpha=A, ratio=1)), 'how': 'statsmodels TTestIndPower'})
for d, n, tab in [(0.8, 15, 80), (0.5, 34, 80), (0.8, 19, 90), (0.5, 44, 90)]:
    out['cases'].append({'design': 'paired', 'd': d, 'n': n, 'table': tab, 'ref': float(TTestPower().power(d, nobs=n, alpha=A)), 'how': 'statsmodels TTestPower (dz; equals d at a link of 0.5)'})
for f, n, tab in [(0.40, 22, 80), (0.25, 53, 80), (0.40, 28, 90)]:
    out['cases'].append({'design': 'three', 'f': f, 'n': n, 'table': tab, 'ref': float(FTestAnovaPower().power(f, nobs=3 * n, alpha=A, k_groups=3)), 'how': 'statsmodels FTestAnovaPower (the classical F test; Tally runs Welch\'s ANOVA, checked against route 3)'})
# 2. noncentral t on the holder means: the variance of a holder mean is sd^2 (icc + (1 - icc) / m).
for d, H, m, icc, tab in [(0.8, 11, 4, 0.20, 80), (0.5, 27, 4, 0.20, 80), (0.8, 9, 4, 0.05, 80), (0.8, 7, 25, 0.20, 80), (0.8, 15, 4, 0.20, 90)]:
    dh = d / math.sqrt(icc + (1 - icc) / m)
    out['cases'].append({'design': 'holders', 'd': d, 'H': H, 'm': m, 'icc': icc, 'table': tab, 'ref': nct_power(dh * math.sqrt(H / 2), 2 * H - 2), 'how': 'SciPy noncentral t on the holder means'})
# 2b. C32, the additive model (11 November 2026): the sides with sex as a second term. A share of the variation lies
# between the sexes and comes out of the spread, so the SD within a sex is sqrt(1 - share); one degree of freedom
# goes to sex. With sexes in separate holders, the same on the holder means.
for d, n, share, tab in [(0.8, 22, 0.2, 80), (0.5, 52, 0.2, 80), (0.8, 30, 0.2, 90)]:
    out['cases'].append({'design': 'additive', 'd': d, 'n': n, 'share': share, 'table': tab, 'ref': nct_power(d / math.sqrt(1 - share) * math.sqrt(n / 2), 2 * n - 3), 'how': 'SciPy noncentral t, residual df 2n - 3, SD within a sex'})
for d, H, m, icc, share, tab in [(0.8, 10, 4, 0.20, 0.2, 80), (0.8, 14, 4, 0.20, 0.2, 90)]:
    dh = d / math.sqrt((1 - share) * (icc + (1 - icc) / m))
    out['cases'].append({'design': 'additive-holders', 'd': d, 'H': H, 'm': m, 'icc': icc, 'share': share, 'table': tab, 'ref': nct_power(dh * math.sqrt(H / 2), 2 * H - 3), 'how': 'SciPy noncentral t on the holder means, residual df 2H - 3'})
# The smallest difference (in SDs) found in 80 of 100 with n a side (the formula of engine.js detectable()).
out['delta80'] = [{'n': n, 'ref': float(brentq(lambda d: nct_power(d * math.sqrt(n / 2), 2 * n - 2) - 0.8, 0.01, 4))} for n in (4, 14, 26)]

# 3. An independent simulation.
R = 20000
def welch_p(a, b):
    va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b)
    t = (b.mean() - a.mean()) / math.sqrt(va + vb)
    df = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    return 2 * ss.t.sf(abs(t), df)
def welch_anova_p(gs):
    k = len(gs); n = np.array([len(g) for g in gs]); m = np.array([g.mean() for g in gs]); v = np.array([g.var(ddof=1) for g in gs])
    w = n / v; mw = (w * m).sum() / w.sum(); lam = ((1 - w / w.sum()) ** 2 / (n - 1)).sum()
    F = ((w * (m - mw) ** 2).sum() / (k - 1)) / (1 + 2 * (k - 2) / (k * k - 1) * lam)
    return ss.f.sf(F, k - 1, (k * k - 1) / (3 * lam))
def ancova_p(x, y, g):
    def rss(X): b, *_ = np.linalg.lstsq(X, y, rcond=None); r = y - X @ b; return r @ r
    one = np.ones_like(x); full, red = rss(np.column_stack([one, g, x])), rss(np.column_stack([one, x]))
    df2 = len(y) - 3
    return ss.f.sf((red - full) / (full / df2), 1, df2)
def sim(name, draw, pfun, **more):
    for eff, key in ((1, 'power'), (0, 'null')):
        rng = np.random.default_rng([20261111, len(out['sims']) if 'sims' in out else 0, eff])
        hits = sum(pfun(*draw(rng, eff)) < A for _ in range(R))
        more[key] = hits / R
    out.setdefault('sims', []).append({'design': name, 'runs': R, **more})
out['sims'] = []
sim('two', lambda r, e: (r.normal(0, 1, 26), r.normal(0.8 * e, 1, 26)), welch_p, d=0.8, n=26)
sim('three', lambda r, e: ([r.normal(m * e, 1, 22) for m in (0, 0.49, 0.98)],), welch_anova_p, effects=[0, 0.49, 0.98], n=22)
def holders(r, e, H=11, m=4, icc=0.2, d=0.8):
    def side(mu): return (mu + math.sqrt(icc) * r.normal(size=(H, 1)) + math.sqrt(1 - icc) * r.normal(size=(H, m))).mean(axis=1)
    return side(0), side(d * e)
sim('holders', holders, welch_p, d=0.8, H=11, m=4, icc=0.2)
def startend(r, e, n=20, rho=0.5, d=0.8):
    b = math.sqrt(rho) * r.normal(size=2 * n); g = np.repeat([0.0, 1.0], n)
    x = b + math.sqrt(1 - rho) * r.normal(size=2 * n); y = b + math.sqrt(1 - rho) * r.normal(size=2 * n) + d * e * g
    return x, y, g
sim('ancova', startend, ancova_p, d=0.8, n=20, rho=0.5)
# C32: sex shifts every value by half the difference either way; the test is least squares on side and sex, written
# here with NumPy's lstsq. Added after the others, so their random streams are unchanged.
def additive_p(y, g, s):
    def rss(X): b, *_ = np.linalg.lstsq(X, y, rcond=None); r = y - X @ b; return r @ r
    one = np.ones_like(y); full, red = rss(np.column_stack([one, s, g])), rss(np.column_stack([one, s]))
    df2 = len(y) - 3
    return ss.f.sf((red - full) / (full / df2), 1, df2)
def with_sex(r, e, n=22, share=0.2, d=0.8):
    g = np.repeat([0.0, 1.0], n); s = np.tile([-1.0, 1.0], n)
    return math.sqrt(share) * s + math.sqrt(1 - share) * r.normal(size=2 * n) + d * e * g, g, s
sim('additive', with_sex, additive_p, d=0.8, n=22, share=0.2)
def with_sex_start(r, e, n=20, rho=0.5, share=0.2, d=0.8):
    g = np.repeat([0.0, 1.0], n); s = np.tile([-1.0, 1.0], n); k = math.sqrt(1 - share)
    b = math.sqrt(rho) * r.normal(size=2 * n)
    x = math.sqrt(share) * s + k * (b + math.sqrt(1 - rho) * r.normal(size=2 * n)); y = math.sqrt(share) * s + k * (b + math.sqrt(1 - rho) * r.normal(size=2 * n)) + d * e * g
    return x, y, g, s
def additive_start_p(x, y, g, s):
    def rss(X): b, *_ = np.linalg.lstsq(X, y, rcond=None); r = y - X @ b; return r @ r
    one = np.ones_like(y); full, red = rss(np.column_stack([one, s, x, g])), rss(np.column_stack([one, s, x]))
    df2 = len(y) - 4
    return ss.f.sf((red - full) / (full / df2), 1, df2)
sim('additive-start', with_sex_start, additive_start_p, d=0.8, n=20, rho=0.5, share=0.2)
# The cost of ignoring sex: the same data through Welch's t test (what the tester did before C32).
sim('sex-ignored', lambda r, e: (lambda y, g, s: (y[g == 0], y[g == 1]))(*with_sex(r, e)), welch_p, d=0.8, n=22, share=0.2)
(pathlib.Path(__file__).resolve().parent / 'fixtures' / 'power-refs.json').write_text(json.dumps(out, indent=1) + '\n')
for c in out['cases']: print(c['design'], {k: v for k, v in c.items() if k not in ('design', 'how')})
print(out['delta80']); print(out['sims'])
