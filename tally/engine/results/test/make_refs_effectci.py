# References for effectci.mjs (intervals on overall effect sizes; test/effectci.test.mjs). Run: python3 -I make_refs_effectci.py
# Tools: SciPy 1.18.1 (ncf, ncx2, brentq) and, independent of Boost, mpmath 1.4.1 Poisson-mixture series for the
# noncentral F and chi-square cdf (50 digits). R is not installed here. All data are invented examples.
import json, math
import numpy as np
from scipy import stats, optimize
import mpmath as mp
mp.mp.dps = 50


def ncf_cdf_mp(x, d1, d2, lam):
    y = mp.mpf(d1) * x / (d1 * x + d2); h = mp.mpf(lam) / 2; s = mp.mpf(0); j = 0
    while True:
        t = mp.exp(-h) * h ** j / mp.factorial(j) * mp.betainc(mp.mpf(d1) / 2 + j, mp.mpf(d2) / 2, 0, y, regularized=True)
        s += t; j += 1
        if j > h + 10 and t < mp.mpf(10) ** -30:
            return s


def ncx2_cdf_mp(x, df, lam):
    h = mp.mpf(lam) / 2; s = mp.mpf(0); j = 0
    while True:
        t = mp.exp(-h) * h ** j / mp.factorial(j) * mp.gammainc(mp.mpf(df) / 2 + j, 0, mp.mpf(x) / 2, regularized=True)
        s += t; j += 1
        if j > h + 10 and t < mp.mpf(10) ** -30:
            return s


def interval(cdf, level=0.95):
    a = (1 - level) / 2; c0 = cdf(0.0); out = []
    for tgt in (1 - a, a):
        if c0 <= tgt:
            out.append(0.0); continue
        hi = 1.0
        while cdf(hi) > tgt:
            hi *= 2
        out.append(optimize.brentq(lambda l: cdf(l) - tgt, 0, hi, xtol=1e-13, rtol=1e-14))
    return out, bool(c0 <= 1 - a)


def mp_root(cdf, tgt, guess):
    return float(mp.findroot(lambda l: cdf(l) - tgt, guess)) if guess > 0 else 0.0


def f_case(F, d1, d2, n=None):
    lam, tr = interval(lambda l: stats.ncf.cdf(F, d1, d2, l) if l > 0 else stats.f.cdf(F, d1, d2))
    lmp = [mp_root(lambda l: ncf_cdf_mp(F, d1, d2, l), t, g) for t, g in zip((0.975, 0.025), lam)]
    n = n or d1 + d2 + 1   # lambda / (lambda + N), N = total units (Cohen 1988; Steiger 2004)
    return {'F': F, 'df': [d1, d2], 'lambda': lam, 'lambda_mpmath': lmp, 'ci': [l / (l + n) for l in lam], 'truncated': tr}


out = {}
# One-way ANOVA: the data of refs-basic.json "three"
three = {'A': [4.1, 5.2, 3.9, 4.8, 5.0], 'B': [5.9, 6.4, 5.1, 6.8, 6.0, 5.7], 'C': [4.4, 4.0, 5.1, 4.6]}
F, _ = stats.f_oneway(*three.values()); N = sum(len(v) for v in three.values())
out['anova'] = {'data': three, **f_case(float(F), 2, N - 3)}
# Research file worked examples (k = 3): n 5, F 4 and 8; n 8, F 4 (expected 0 to 0.62, 0.08 to 0.73, 0 to 0.49)
out['worked'] = [f_case(4.0, 2, 12), f_case(8.0, 2, 12), f_case(4.0, 2, 21)]

# Two-way, balanced 3 x 2, 4 per cell (Type II = Type III here); F from the balanced sums of squares
rng = np.random.default_rng(20261122)
A, Bl, n = ['c', 'x', 'y'], ['f', 'm'], 4
eff = {('c', 'f'): 10, ('c', 'm'): 11, ('x', 'f'): 13.5, ('x', 'm'): 13, ('y', 'f'): 11, ('y', 'm'): 13.5}
rows = [(a, b, round(float(eff[(a, b)] + rng.normal(0, 1.2)), 2)) for a in A for b in Bl for _ in range(n)]
y = np.array([r[2] for r in rows]); g = y.mean()
ma = {a: y[[r[0] == a for r in rows]].mean() for a in A}
mb = {b: y[[r[1] == b for r in rows]].mean() for b in Bl}
mc = {(a, b): y[[r[0] == a and r[1] == b for r in rows]].mean() for a in A for b in Bl}
ssA = len(Bl) * n * sum((ma[a] - g) ** 2 for a in A)
ssB = len(A) * n * sum((mb[b] - g) ** 2 for b in Bl)
ssAB = n * sum((mc[(a, b)] - ma[a] - mb[b] + g) ** 2 for a in A for b in Bl)
ssE = sum((r[2] - mc[(r[0], r[1])]) ** 2 for r in rows); dfE = len(rows) - len(A) * len(Bl); mse = ssE / dfE
terms = {}
for name, ss, df in (('genotype', ssA, 2), ('sex', ssB, 1), ('genotype:sex', ssAB, 2)):
    Fv = (ss / df) / mse; c = f_case(Fv, df, dfE, len(rows))
    c['partial_omega2_raw'] = df * (Fv - 1) / (df * (Fv - 1) + len(rows)); c['partial_omega2'] = max(0.0, c['partial_omega2_raw']); terms[name] = c
out['twoway'] = {'data': {'y': [r[2] for r in rows], 'genotype': [r[0] for r in rows], 'sex': [r[1] for r in rows]}, 'terms': terms}


def chi_case(tbl):
    t = np.array(tbl, float); N = t.sum(); r, c = t.shape
    E = np.outer(t.sum(1), t.sum(0)) / N; x2 = float(((t - E) ** 2 / E).sum()); df = (r - 1) * (c - 1); m = min(r, c)
    phi2 = max(0, x2 / N - (r - 1) * (c - 1) / (N - 1)); rt = r - (r - 1) ** 2 / (N - 1); ct = c - (c - 1) ** 2 / (N - 1)
    res = {'table': tbl, 'chi2': x2, 'df': df, 'V': math.sqrt(x2 / (N * (m - 1))), 'Vcorrected': math.sqrt(phi2 / min(rt - 1, ct - 1))}
    if stats.ncx2.cdf(x2, df, 1e4) > 0.025:
        res['beyond'] = True; return res
    lam, tr = interval(lambda l: stats.ncx2.cdf(x2, df, l) if l > 0 else stats.chi2.cdf(x2, df))
    res['lambda_mpmath'] = [mp_root(lambda l: ncx2_cdf_mp(x2, df, l), t, g) for t, g in zip((0.975, 0.025), lam)]
    res.update({'lambda': lam, 'ci': [math.sqrt(l / (N * (m - 1))) for l in lam], 'truncated': tr})
    return res


out['chisq'] = {
    'r3': chi_case([[20, 15, 5], [10, 15, 15], [8, 12, 20]]),   # 3 groups x 3 outcomes
    'weak': chi_case([[12, 10, 9], [10, 11, 12]]),              # 2 groups x 3 outcomes, little association
    'bin': chi_case([[30, 10], [18, 22]]),                      # 2 x 2 (rows group 1, group 2; columns yes, no)
    'huge': chi_case([[9000, 1000], [1000, 9000]]),             # upper lambda beyond 1e4
}
json.dump(out, open('refs-effectci.json', 'w'), indent=1)
print(json.dumps({k: (v.get('ci'), v.get('lambda'), v.get('lambda_mpmath')) for k, v in out['chisq'].items()}))
print(out['anova']['ci'], out['anova']['lambda'], out['anova']['lambda_mpmath'])
for k, v in terms.items():
    print(k, v['F'], v['ci'], v['lambda'], v['lambda_mpmath'])
