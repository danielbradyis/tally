# References for tests/dead-paths-3a.test.mjs (job dead-paths-3a, 6 Dec 2026). Python: numpy, SciPy, pandas, statsmodels.
# Run from tally/: python3 tests/dead-paths-3a-refs.py > tests/dead-paths-3a-refs.json     MIT License, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np, pandas as pd
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm

out = {}

# W4 + E8: two-way ANOVA on vial means with the genotype allowed for, Type III, sum-to-zero contrasts (as R with
# options(contrasts = c("contr.sum", "contr.poly")) and car::Anova(type = 3)); the same formula as w4Data() in the test
def w4_rows():
    rows, v = [], 0
    for g in range(2):
        for s in range(2):
            for k in range(2):
                for r in range(3):
                    v += 1
                    n = 1 if v % 4 == 0 else 3
                    for i in range(n):
                        y = round(10 + 1.5 * g + 0.8 * s + 0.6 * g * s + 0.5 * k + ((v * 7 + i * 3 + g * 5 + s * 11 + k * 13) % 9) * 0.21, 4)
                        rows.append(dict(vial='V%d' % v, G=['Control', 'Drug'][g], S=['Female', 'Male'][s], K=['wt', 'mut'][k], y=y))
    return pd.DataFrame(rows)
d = w4_rows().groupby(['vial', 'G', 'S', 'K'], as_index=False)['y'].mean()
m = smf.ols('y ~ C(G, Sum) * C(S, Sum) + C(K, Sum)', d).fit()
a = anova_lm(m, typ=3)
term = {'factor': 'C(G, Sum)', 'by': 'C(S, Sum)', 'block': 'C(K, Sum)', 'factor:by': 'C(G, Sum):C(S, Sum)'}
out['w4'] = {'vials': int(len(d)), 'residualDf': int(m.df_resid), 'rows': {t: {'F': float(a.loc[n, 'F']), 'p': float(a.loc[n, 'PR(>F)'])} for t, n in term.items()}}


# E6: the generalised CMH test for general association, given in turn, each fly its own stratum (Landis, Heyman and Koch 1978; as
# vcdExtra::CMHtest(~ condition + colour | fly), "general association"), written out here with numpy; the same formula as e6Data() in the test
CONDS = ['Water', 'Sugar', 'Yeast']; CATS = ['red', 'green', 'blue']
def e6_cat(f, c):
    return 'blue' if c == 2 and f % 3 != 1 else CATS[(f * 5 + c * c * 7 + (f % 4) * c) % 3]
def lhk(strata, groups, cats):
    G, C = len(groups), len(cats)
    D = np.zeros((G - 1) * (C - 1)); V = np.zeros((len(D), len(D)))
    for st in strata:
        n = np.array([[st[g].count(c) for c in cats] for g in groups], float); N = n.sum(); r = n.sum(1); c = n.sum(0)
        if N < 2: continue
        e = np.outer(r, c) / N
        D += (n - e)[:-1, :-1].ravel()
        Vr = (np.diag(r) * N - np.outer(r, r))[:-1, :-1]; Vc = (np.diag(c) * N - np.outer(c, c))[:-1, :-1]
        V += np.kron(Vr, Vc) / (N * N * (N - 1))
    Q = float(D @ np.linalg.solve(V, D)); df = (G - 1) * (C - 1)
    from scipy import stats
    return {'Q': Q, 'df': df, 'p': float(stats.chi2.sf(Q, df))}
e6 = [{g: [e6_cat(f, i)] for i, g in enumerate(CONDS)} for f in range(30)]
out['e6'] = lhk(e6, CONDS, CATS)
# each condition against the first, each category against the rest: the Mantel-Haenszel odds ratio with the Robins-Breslow-Greenland 95% CI
# (statsmodels StratifiedTable), each fly a stratum; a stratum with fewer than 2 values carries nothing
from statsmodels.stats.contingency_tables import StratifiedTable
def mh(strata, a, b, cat):
    tabs = []
    for st in strata:
        t = np.array([[st[b].count(cat), len(st[b]) - st[b].count(cat)], [st[a].count(cat), len(st[a]) - st[a].count(cat)]], float)
        if t.sum() >= 2: tabs.append(t)
    s = StratifiedTable(tabs); lo, hi = s.oddsratio_pooled_confint()
    return {'or': float(s.oddsratio_pooled), 'ci': [float(lo), float(hi)]}
out['e6_each'] = {f'{g}|{c}': mh(e6, 'Water', g, c) for g in CONDS[1:] for c in CATS}


# E5: coxinteraction stratified by the genotype: coxph(Surv(days, died) ~ group * sex + strata(genotype)), Efron ties (statsmodels PHReg);
# the likelihood-ratio test of the interaction and the profile-likelihood 95% CI of the ratio of hazard ratios; e5Data() in the test
from statsmodels.duration.hazard_regression import PHReg
from scipy import optimize, stats as st
rows, n = [], 0
for k in range(2):
    for g in range(2):
        for s in range(2):
            for i in range(12):
                n += 1
                base = [40, 28][k] * ((0.55 if s else 0.85) if g else 1) * (0.9 if s else 1)
                t = round(base * (0.35 + ((i * 7 + n * 3 + g * 5 + s * 2 + k) % 13) / 9) * 10) / 10
                rows.append((t, 0 if (i + n) % 7 == 0 else 1, g, s, k))
T = np.array([r[0] for r in rows]); E = np.array([r[1] for r in rows]); G = np.array([r[2] for r in rows], float); S = np.array([r[3] for r in rows], float); K = np.array([r[4] for r in rows])
full = np.column_stack([G, S, G * S]); red = np.column_stack([G, S])
ff = PHReg(T, full, status=E, strata=K, ties='efron').fit(); fr = PHReg(T, red, status=E, strata=K, ties='efron').fit()
lr = 2 * (ff.llf - fr.llf)
def prof(b):  # the interaction fixed at b: the best log likelihood over the rest (an offset)
    return PHReg(T, red, status=E, strata=K, ties='efron', offset=b * G * S).fit().llf
crit = ff.llf - st.chi2.ppf(0.95, 1) / 2; b0 = ff.params[2]
lo = optimize.brentq(lambda b: prof(b) - crit, b0 - 5, b0); hi = optimize.brentq(lambda b: prof(b) - crit, b0, b0 + 5)
out['e5'] = {'coef': float(b0), 'rhr': float(np.exp(b0)), 'lr': float(lr), 'p': float(st.chi2.sf(lr, 1)), 'ci': [float(np.exp(lo)), float(np.exp(hi))]}


# E3: one rate per fly (the unweighted least-squares slope of its mass on the day, numpy polyfit), then Welch's t test (SciPy) and the Welch
# 95% CI of the difference; e3Data() in the test: F3 has one day only (left out), F7 two days, F12 eight days
def e3_rows():
    rows = []
    for g in range(2):
        for f in range(10):
            fid = 'F%d' % (g * 10 + f + 1)
            days = [0] if fid == 'F3' else [0, 6] if fid == 'F7' else list(range(8)) if fid == 'F12' else [0, 2, 4, 6]
            for d in days:
                rows.append((fid, g, d, round(5 + 0.1 * f + (0.30 + 0.12 * g + 0.02 * ((f * 7 + g) % 5)) * d + ((f * 3 + d * 5 + g) % 7) * 0.05, 4)))
    return rows
r3 = e3_rows(); slopes = {0: [], 1: []}
for fid in dict.fromkeys(x[0] for x in r3):
    pts = [x for x in r3 if x[0] == fid]
    if len(set(x[2] for x in pts)) < 2: continue
    slopes[pts[0][1]].append(float(np.polyfit([x[2] for x in pts], [x[3] for x in pts], 1)[0]))
a3, b3 = np.array(slopes[1]), np.array(slopes[0])
w = st.ttest_ind(a3, b3, equal_var=False)
va, vb = a3.var(ddof=1) / len(a3), b3.var(ddof=1) / len(b3); se = np.sqrt(va + vb); dfw = (va + vb) ** 2 / (va ** 2 / (len(a3) - 1) + vb ** 2 / (len(b3) - 1))
dm = a3.mean() - b3.mean(); q = st.t.ppf(0.975, dfw)
out['e3'] = {'n': [len(b3), len(a3)], 't': float(w.statistic), 'p': float(w.pvalue), 'diff': float(dm), 'ci': [float(dm - q * se), float(dm + q * se)], 'df': float(dfw)}


# W4 partial omega squared and its 95% CI (noncentral F inversion, lambda / (lambda + N), N the vials; as the engine and MBESS-style ci)
def omega_ci(F, df1, df2, N):
    est = max(0.0, df1 * (F - 1) / (df1 * (F - 1) + N))
    f = lambda lam, q: st.ncf.cdf(F, df1, df2, lam) - q if lam > 0 else st.f.cdf(F, df1, df2) - q
    def lam_at(q):
        if st.f.cdf(F, df1, df2) < q: return 0.0
        hi = 1.0
        while f(hi, q) > 0: hi *= 2
        return optimize.brentq(lambda l: f(l, q), 1e-12, hi, xtol=1e-14)
    lo, hi = lam_at(0.975), lam_at(0.025)
    return {'estimate': est, 'ci': [lo / (lo + N), hi / (hi + N)]}
for t in out['w4']['rows']:
    out['w4']['rows'][t]['omega'] = omega_ci(out['w4']['rows'][t]['F'], 1, out['w4']['residualDf'], out['w4']['vials'])

# E3 on the log scale: each fly's slope of ln(mass) on the day, Welch's t test, the difference with its Welch CI, each read as a relative
# percentage change per day, 100(e^x - 1)
def welch_ref(a, b):
    a, b = np.array(a), np.array(b); w = st.ttest_ind(a, b, equal_var=False)
    va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b); se = np.sqrt(va + vb); dfw = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    dm = a.mean() - b.mean(); q = st.t.ppf(0.975, dfw)
    return {'t': float(w.statistic), 'p': float(w.pvalue), 'diff': float(dm), 'ci': [float(dm - q * se), float(dm + q * se)]}
def fly_slopes(rows, f=lambda v: v, time=lambda d: d):
    out_ = {0: [], 1: []}
    for fid in dict.fromkeys(x[0] for x in rows):
        pts = [x for x in rows if x[0] == fid]
        if len(set(time(x[2]) for x in pts)) < 2: continue
        out_[pts[0][1]].append(float(np.polyfit([time(x[2]) for x in pts], [f(x[3]) for x in pts], 1)[0]))
    return out_
sl = fly_slopes(r3, np.log); e = welch_ref(sl[1], sl[0])
e['pct'] = [float(100 * np.expm1(v)) for v in [e['diff']] + e['ci']]
out['e3log'] = e

# E3 with calendar dates (the day column as dates from 24 March 2026, across the clock change of 29 March): days between dates by the calendar,
# so the rates and Welch's test equal those on day numbers
import datetime as dt
d0 = dt.date(2026, 3, 24)
sl = fly_slopes([(x[0], x[1], (d0 + dt.timedelta(days=x[2])).isoformat(), x[3]) for x in r3], time=lambda s_: (dt.date.fromisoformat(s_) - d0).days)
out['e3dates'] = welch_ref(sl[1], sl[0])

# E3 with two questions on vial means: each fly's slope over the days, the vial mean of its flies' slopes, then two-way ANOVA (group x sex),
# Type III with sum-to-zero contrasts (statsmodels); the same formula as e3twData() in the test
rows3 = []
for g in range(2):
    for s_ in range(2):
        for v in range(3):
            vial = 'V%d' % (g * 6 + s_ * 3 + v + 1)
            for i in range(3):
                fid = '%s-%d' % (vial, i + 1)
                for d in [0, 2, 4]:
                    rows3.append((vial, fid, g, s_, d, round(5 + 0.2 * i + (0.3 + 0.1 * g + 0.05 * s_ + 0.08 * g * s_ + 0.01 * ((v * 5 + i * 3 + g + s_) % 7)) * d + ((v * 3 + i * 5 + d * 7 + g + 2 * s_) % 6) * 0.04, 4)))
vs = []
for vial in dict.fromkeys(x[0] for x in rows3):
    fl = [x for x in rows3 if x[0] == vial]
    sls = [np.polyfit([x[4] for x in fl if x[1] == fid], [x[5] for x in fl if x[1] == fid], 1)[0] for fid in dict.fromkeys(x[1] for x in fl)]
    vs.append(dict(G=['Control', 'Drug'][fl[0][2]], S=['Female', 'Male'][fl[0][3]], y=float(np.mean(sls))))
d3 = pd.DataFrame(vs); m3 = smf.ols('y ~ C(G, Sum) * C(S, Sum)', d3).fit(); a3_ = anova_lm(m3, typ=3)
out['e3tw'] = {'vials': len(d3), 'residualDf': int(m3.df_resid), 'rows': {t: {'F': float(a3_.loc[n, 'F']), 'p': float(a3_.loc[n, 'PR(>F)'])} for t, n in {'factor': 'C(G, Sum)', 'by': 'C(S, Sum)', 'factor:by': 'C(G, Sum):C(S, Sum)'}.items()}}

print(json.dumps(out, indent=1))
