# End-to-end reference cross-check: the independent Python reference (job tally-beta-e2e-scipy-crosscheck, 16 Dec 2026).
# Reads the scenarios run.mjs wrote (each scenario's clean "truth" only, never Tally's output) and computes every statistic with
# scipy.stats and statsmodels, or from the textbook formula where SciPy has no function (Dunn, Games-Howell, Huynh-Feldt-Lecoutre,
# Newcombe's paired interval, Carkeet's exact limits of agreement). Where a test has several accepted conventions, each is computed
# under its own name, so run.mjs compares Tally with the convention Tally says it used.
# Run: python3 -I scipy_ref.py scenarios.json refs.json      MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, sys, itertools, warnings
import numpy as np
from scipy import stats, optimize, special
warnings.filterwarnings('ignore')

def f(x):
    if x is None: return None
    try: x = float(x)
    except Exception: return None
    return x if math.isfinite(x) else (None if math.isnan(x) else ('inf' if x > 0 else '-inf'))

def J(df): return float('nan') if df <= 1 else math.exp(special.gammaln(df / 2) - 0.5 * math.log(df / 2) - special.gammaln((df - 1) / 2))

def nct_ci(t, df, level=0.95):
    try: return _nct_ci(t, df, level)
    except Exception: return float('nan'), float('nan')

def _nct_ci(t, df, level=0.95):
    """the noncentrality parameters whose noncentral t puts t at the upper and lower tails (Steiger and Fouladi inversion)"""
    a = (1 - level) / 2
    def root(p):
        g = lambda nc: stats.nct.cdf(t, df, nc) - p
        lo, hi = t - 10 - abs(t), t + 10 + abs(t)
        while g(lo) < 0: lo -= 10 + abs(lo)
        while g(hi) > 0: hi += 10 + abs(hi)
        return optimize.brentq(g, lo, hi, xtol=1e-12)
    return root(1 - a), root(a)

def holm(ps):
    ps = np.asarray(ps, float); m = len(ps); o = np.argsort(ps); out = np.empty(m); run = 0
    for r, i in enumerate(o): run = max(run, min(1, (m - r) * ps[i])); out[i] = run
    return out.tolist()

def two_group(a, b, pooled):
    a, b = np.asarray(a, float), np.asarray(b, float); n1, n2 = len(a), len(b)
    r = stats.ttest_ind(b, a, equal_var=pooled)
    ci = r.confidence_interval(0.95)
    out = dict(t=f(r.statistic), df=f(r.df), p=f(r.pvalue), diff=f(b.mean() - a.mean()), ci=[f(ci.low), f(ci.high)], mean1=f(a.mean()), mean2=f(b.mean()), sd1=f(a.std(ddof=1)) if n1 > 1 else None, sd2=f(b.std(ddof=1)) if n2 > 1 else None, n=[n1, n2])
    if n1 > 1 and n2 > 1:
        sp = math.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / (n1 + n2 - 2))
        if sp > 0:
            d = (b.mean() - a.mean()) / sp; dfp = n1 + n2 - 2; k = math.sqrt(n1 * n2 / (n1 + n2)); j = J(dfp)
            lo, hi = nct_ci(d * k, dfp)
            out['g'] = f(j * d); out['g_ci_J'] = [f(j * lo / k), f(j * hi / k)]; out['g_ci_raw'] = [f(lo / k), f(hi / k)]
    return out

def _two_sided(dist_vals, dist_p, obs, centre):
    """two conventions for an exact two-sided P: as or more extreme than the observed distance from the centre; twice the smaller tail"""
    eps = 1e-9
    p_abs = dist_p[np.abs(dist_vals - centre) >= abs(obs - centre) - eps].sum()
    p_dbl = min(1.0, 2 * min(dist_p[dist_vals <= obs + eps].sum(), dist_p[dist_vals >= obs - eps].sum()))
    return float(min(1.0, p_abs)), float(p_dbl)

def exact_rank_sum(a, b, limit=80):
    """the permutation distribution of the rank sum of b given the tied midranks (dynamic programming on doubled ranks)"""
    allv = np.concatenate([a, b]); N, m = len(allv), len(b)
    if N > limit: return None
    R = np.rint(2 * stats.rankdata(allv)).astype(int); S = R.sum()
    dp = np.zeros((m + 1, S + 1)); dp[0, 0] = 1.0
    for r in R:
        dp[1:, r:] = dp[1:, r:] + dp[:-1, :S + 1 - r]
    cnt = dp[m]; vals = np.nonzero(cnt)[0]; pr = cnt[vals] / cnt[vals].sum()
    U = vals / 2 - m * (m + 1) / 2; Rb = np.rint(2 * stats.rankdata(allv)[len(a):].sum()) / 2 - m * (m + 1) / 2
    return _two_sided(U, pr, Rb, len(a) * m / 2)

def exact_signed_rank(nz, limit=60):
    if len(nz) > limit or not len(nz): return None
    R = np.rint(2 * stats.rankdata(np.abs(nz))).astype(int); S = R.sum(); dp = np.zeros(S + 1); dp[0] = 1.0
    for r in R: dp[r:] = dp[r:] + dp[:S + 1 - r].copy()
    vals = np.nonzero(dp)[0]; pr = dp[vals] / dp[vals].sum(); V = R[nz > 0].sum()
    return _two_sided(vals / 2, pr, V / 2, S / 4)

def mann_whitney(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ties = len(np.unique(np.concatenate([a, b]))) < len(a) + len(b)
    out = dict(U2=f(stats.mannwhitneyu(b, a).statistic), U1=f(stats.mannwhitneyu(a, b).statistic), ties=bool(ties))
    for meth in ['exact', 'asymptotic']:
        for cc in [True, False]:
            if meth == 'exact' and not cc: continue
            try: out['p_' + meth + ('_cc' if cc and meth == 'asymptotic' else '')] = f(stats.mannwhitneyu(b, a, method=meth, use_continuity=cc).pvalue)
            except Exception: pass
    out['hl'] = f(np.median(np.subtract.outer(b, a)))
    e = exact_rank_sum(a, b)
    if e: out['p_exact_ties'], out['p_exact_ties_double'] = f(e[0]), f(e[1])
    return out

def signed_rank(d):
    d = np.asarray(d, float); nz = d[d != 0]
    out = dict(n=len(d), zeros=int((d == 0).sum()), mean=f(d.mean()) if len(d) else None)
    if len(nz):
        rk = stats.rankdata(np.abs(nz)); out['V'] = f(rk[nz > 0].sum()); out['ties'] = bool(len(np.unique(np.abs(nz))) < len(nz))
        for meth, cc in [('exact', False), ('approx', False), ('approx', True)]:
            try: out['p_' + meth + ('_cc' if cc else '')] = f(stats.wilcoxon(nz, zero_method='wilcox', method=meth, correction=cc).pvalue)
            except Exception: pass
        e = exact_signed_rank(nz)
        if e: out['p_exact_ties'], out['p_exact_ties_double'] = f(e[0]), f(e[1])
        w = (nz[:, None] + nz[None, :]) / 2; iu = np.triu_indices(len(nz))
        out['hl_nz'] = f(np.median(w[iu]))
        dd = d; w2 = (dd[:, None] + dd[None, :]) / 2; iu2 = np.triu_indices(len(dd)); out['hl_all'] = f(np.median(w2[iu2]))
    return out

def one_sample_t(x, mu):
    x = np.asarray(x, float); n = len(x)
    r = stats.ttest_1samp(x, mu); ci = r.confidence_interval(0.95)
    out = dict(t=f(r.statistic), df=f(r.df), p=f(r.pvalue), diff=f(x.mean() - mu), ci=[f(ci.low - mu), f(ci.high - mu)], n=n)
    s = x.std(ddof=1) if n > 1 else 0
    if n > 1 and s > 0:
        d = (x.mean() - mu) / s; j = J(n - 1); lo, hi = nct_ci(d * math.sqrt(n), n - 1)
        out['g'] = f(j * d); out['g_ci_J'] = [f(j * lo / math.sqrt(n)), f(j * hi / math.sqrt(n))]; out['g_ci_raw'] = [f(lo / math.sqrt(n)), f(hi / math.sqrt(n))]
    return out

def bland_altman(pairs):
    p = np.asarray(pairs, float); d = p[:, 1] - p[:, 0]; n = len(d); m = d.mean(); s = d.std(ddof=1); z = stats.norm.ppf(0.975); tq = stats.t.ppf(0.975, n - 1)
    se_l = s * math.sqrt(1 / n + z * z / (2 * (n - 1)))
    lo, hi = m - z * s, m + z * s
    out = dict(bias=f(m), bias_ci=[f(m - tq * s / math.sqrt(n)), f(m + tq * s / math.sqrt(n))], sd=f(s), lower=f(lo), upper=f(hi), n=n,
               t=f(m / (s / math.sqrt(n))) if s > 0 else None, p=f(stats.ttest_1samp(d, 0).pvalue),
               lower_ci_approx=[f(lo - tq * se_l), f(lo + tq * se_l)], upper_ci_approx=[f(hi - tq * se_l), f(hi + tq * se_l)])
    if s > 0:   # Carkeet (2015): exact, from the noncentral t with noncentrality z * sqrt(n)
        nc = z * math.sqrt(n); q1, q2 = stats.nct.ppf([0.025, 0.975], n - 1, nc)
        out['lower_ci_exact'] = [f(m - s * q2 / math.sqrt(n)), f(m - s * q1 / math.sqrt(n))]; out['upper_ci_exact'] = [f(m + s * q1 / math.sqrt(n)), f(m + s * q2 / math.sqrt(n))]
    return out

def welch_anova(gs):
    gs = [np.asarray(g, float) for g in gs]; k = len(gs); n = np.array([len(g) for g in gs]); m = np.array([g.mean() for g in gs]); v = np.array([g.var(ddof=1) for g in gs])
    w = n / v; W = w.sum(); mw = (w * m).sum() / W; tmp = ((1 - w / W) ** 2 / (n - 1)).sum()
    F = ((w * (m - mw) ** 2).sum() / (k - 1)) / (1 + 2 * (k - 2) / (k * k - 1) * tmp); df2 = (k * k - 1) / (3 * tmp)
    pairs = {}; praw = []; keys = []
    for i, j in itertools.combinations(range(k), 2):
        r = stats.ttest_ind(gs[j], gs[i], equal_var=False); se = math.sqrt(v[i] / n[i] + v[j] / n[j])
        dfw = (v[i] / n[i] + v[j] / n[j]) ** 2 / ((v[i] / n[i]) ** 2 / (n[i] - 1) + (v[j] / n[j]) ** 2 / (n[j] - 1))
        qgh = abs(m[j] - m[i]) / se * math.sqrt(2)
        pairs['%d-%d' % (j, i)] = dict(t=f(r.statistic), df=f(r.df), p=f(r.pvalue), diff=f(m[j] - m[i]), ci=[f(x) for x in r.confidence_interval(0.95)],
                                       p_games_howell=f(stats.studentized_range.sf(qgh, k, dfw)))
        praw.append(r.pvalue); keys.append('%d-%d' % (j, i))
    for kk, ph in zip(keys, holm(praw)): pairs[kk]['p_holm'] = f(ph)
    return dict(F=f(F), df1=k - 1, df2=f(df2), p=f(stats.f.sf(F, k - 1, df2)), pairs=pairs)

def classic_anova(gs):
    gs = [np.asarray(g, float) for g in gs]; r = stats.f_oneway(*gs); k = len(gs); N = sum(len(g) for g in gs)
    out = dict(F=f(r.statistic), df1=k - 1, df2=N - k, p=f(r.pvalue), pairs={})
    th = stats.tukey_hsd(*gs); ci = th.confidence_interval(0.95)
    for i, j in itertools.combinations(range(k), 2):
        out['pairs']['%d-%d' % (j, i)] = dict(diff=f(gs[j].mean() - gs[i].mean()), p_tukey=f(th.pvalue[j, i]), ci=[f(ci.low[j, i]), f(ci.high[j, i])])
    return out

def kruskal_dunn(gs):
    gs = [np.asarray(g, float) for g in gs]; r = stats.kruskal(*gs); allv = np.concatenate(gs); N = len(allv); rk = stats.rankdata(allv)
    _, cnt = np.unique(allv, return_counts=True); T = (cnt ** 3 - cnt).sum()
    idx = np.cumsum([0] + [len(g) for g in gs]); R = [rk[idx[i]:idx[i + 1]].mean() for i in range(len(gs))]
    pairs = {}; praw = []; keys = []
    for i, j in itertools.combinations(range(len(gs)), 2):
        se = math.sqrt((N * (N + 1) / 12 - T / (12 * (N - 1))) * (1 / len(gs[i]) + 1 / len(gs[j])))
        z = (R[j] - R[i]) / se; p = 2 * stats.norm.sf(abs(z)); pairs['%d-%d' % (j, i)] = dict(z=f(z), p=f(p), meanRankDifference=f(R[j] - R[i])); praw.append(p); keys.append('%d-%d' % (j, i))
    for kk, ph in zip(keys, holm(praw)): pairs[kk]['p_holm'] = f(ph)
    for kk, pb in zip(keys, praw): pairs[kk]['p_bonferroni'] = f(min(1, pb * len(praw)))
    return dict(H=f(r.statistic), df=len(gs) - 1, p=f(r.pvalue), eps2=f(r.statistic / (N - 1)), pairs=pairs)

def two_way(rows):
    import pandas as pd, statsmodels.formula.api as smf
    from statsmodels.stats.anova import anova_lm
    d = pd.DataFrame(rows)
    out = {}
    m = smf.ols('y ~ C(a, Sum) * C(b, Sum)', d).fit(); a3 = anova_lm(m, typ=3)
    names = {'factor': 'C(a, Sum)', 'by': 'C(b, Sum)', 'factor:by': 'C(a, Sum):C(b, Sum)'}
    out['type3'] = {t: dict(F=f(a3.loc[n, 'F']), p=f(a3.loc[n, 'PR(>F)']), df=f(a3.loc[n, 'df']), ss=f(a3.loc[n, 'sum_sq'])) for t, n in names.items()}
    a2 = anova_lm(smf.ols('y ~ C(a) * C(b)', d).fit(), typ=2)
    n2 = {'factor': 'C(a)', 'by': 'C(b)', 'factor:by': 'C(a):C(b)'}
    out['type2'] = {t: dict(F=f(a2.loc[n, 'F']), p=f(a2.loc[n, 'PR(>F)'])) for t, n in n2.items()}
    out['residualDf'] = f(m.df_resid)
    return out

def rm_anova(M):
    Y = np.asarray(M, float); n, k = Y.shape
    gm = Y.mean(); ssc = n * ((Y.mean(0) - gm) ** 2).sum(); sss = k * ((Y.mean(1) - gm) ** 2).sum(); sst = ((Y - gm) ** 2).sum(); sse = sst - ssc - sss
    df1, df2 = k - 1, (k - 1) * (n - 1); F = (ssc / df1) / (sse / df2)
    S = np.cov(Y, rowvar=False); C = np.eye(k) - 1 / k; Sc = C @ S @ C
    gg = np.trace(Sc) ** 2 / ((k - 1) * np.trace(Sc @ Sc))
    G = 1; hf_lec = ((n - G + 1) * (k - 1) * gg - 2) / ((k - 1) * (n - G - (k - 1) * gg))   # Lecoutre (1991): N - G + 1 for Huynh and Feldt's N; one group, so equal to theirs
    hf_orig = (n * (k - 1) * gg - 2) / ((k - 1) * (n - 1 - (k - 1) * gg))       # Huynh and Feldt (1976)
    out = dict(F=f(F), df1=df1, df2=df2, p=f(stats.f.sf(F, df1, df2)), gg=f(gg), hf_lecoutre=f(min(1, hf_lec)), hf_lecoutre_uncapped=f(hf_lec), hf_original=f(min(1, hf_orig)), ss_condition=f(ssc), ss_error=f(sse))
    for nm, e in [('gg', gg), ('hf_lecoutre', min(1, hf_lec)), ('hf_original', min(1, hf_orig))]: out['p_' + nm] = f(stats.f.sf(F, df1 * e, df2 * e))
    return out

def friedman(M):
    Y = np.asarray(M, float); n, k = Y.shape; r = stats.friedmanchisquare(*Y.T)
    R = np.apply_along_axis(stats.rankdata, 1, Y); T = sum(((np.unique(row, return_counts=True)[1]) ** 3 - np.unique(row, return_counts=True)[1]).sum() for row in Y)
    W = (12 * ((R.sum(0) - n * (k + 1) / 2) ** 2).sum()) / (n * n * (k ** 3 - k) - n * T)
    return dict(chi2=f(r.statistic), df=k - 1, p_chisq=f(r.pvalue), W=f(W), rankSums=[f(x) for x in R.sum(0)])

def pearson(pairs):
    p = np.asarray(pairs, float); r = stats.pearsonr(p[:, 0], p[:, 1]); n = len(p); out = dict(r=f(r.statistic), p=f(r.pvalue), n=n)
    if n > 3 and abs(r.statistic) < 1:
        z = math.atanh(r.statistic); h = stats.norm.ppf(0.975) / math.sqrt(n - 3); out['ci'] = [f(math.tanh(z - h)), f(math.tanh(z + h))]
        out['t'] = f(r.statistic * math.sqrt((n - 2) / (1 - r.statistic ** 2)))
    return out

def spearman(pairs):
    p = np.asarray(pairs, float); n = len(p); r = stats.spearmanr(p[:, 0], p[:, 1]); out = dict(rho=f(r.statistic), p_t=f(r.pvalue), n=n)
    rx, ry = stats.rankdata(p[:, 0]), stats.rankdata(p[:, 1]); out['S'] = f(((rx - ry) ** 2).sum())
    if n <= 9:
        # every ordering of the y ranks (at most 9! = 362880), in chunks: S = sum of squared rank differences is linear in rho
        S0 = ((rx - ry) ** 2).sum(); mid = n * (n * n - 1) / 6; le = ge = ab = tot = 0; it = itertools.permutations(ry)
        while True:
            ch = np.array(list(itertools.islice(it, 40320)))
            if not len(ch): break
            S = ((ch - rx) ** 2).sum(1); tot += len(S); le += (S <= S0 + 1e-9).sum(); ge += (S >= S0 - 1e-9).sum(); ab += (np.abs(S - mid) >= abs(S0 - mid) - 1e-9).sum()
        out['p_exact'] = f(ab / tot); out['p_exact_double'] = f(min(1, 2 * min(le, ge) / tot))
    if n > 9 and len(np.unique(p[:, 0])) == n and len(np.unique(p[:, 1])) == n: out['p_as89'] = f(spearman_as89(n, out['S']))
    if n >= 4 and abs(r.statistic) < 1:   # Bonett and Wright (2000): Fisher z with variance (1 + rho^2 / 2) / (n - 3)
        z = math.atanh(r.statistic); h = stats.norm.ppf(0.975) * math.sqrt((1 + r.statistic ** 2 / 2) / (n - 3)); out['ci_bw'] = [f(math.tanh(z - h)), f(math.tanh(z + h))]
    return out

def prho(n, q, lower):
    """AS 89 (Best and Roberts 1975) as R's prho.c: P(S <= q) or P(S >= q) for Spearman's S, Edgeworth series above n = 9"""
    pv = 0.0 if lower else 1.0
    if q <= 0: return pv
    n3 = n * (n * n - 1) / 3
    if q > n3: return 1 - pv
    b = 1 / n; x = (6 * (q - 1) * b / (n * n - 1) - 1) * math.sqrt(1 / b - 1); y = x * x
    c = [0.2274, 0.2531, 0.1745, 0.0758, 0.1033, 0.3932, 0.0879, 0.0151, 0.0072, 0.0831, 0.0131, 4.6e-4]
    u = x * b * (c[0] + b * (c[1] + c[2] * b) + y * (-c[3] + b * (c[4] + c[5] * b) - y * b * (c[6] + c[7] * b - y * (c[8] - c[9] * b + y * b * (c[10] - c[11] * y)))))
    y = u / math.exp(y / 2); pv = y + stats.norm.sf(x)
    pv = min(1.0, max(0.0, pv))
    return 1 - pv if lower else pv

def spearman_as89(n, S):
    q = round(S)
    p = prho(n, q - 1, False) if q > (n ** 3 - n) / 6 else prho(n, q + 2, True)
    return min(2 * p, 1.0)

def regression(pairs):
    p = np.asarray(pairs, float); r = stats.linregress(p[:, 0], p[:, 1]); n = len(p); tq = stats.t.ppf(0.975, n - 2)
    return dict(slope=f(r.slope), intercept=f(r.intercept), r2=f(r.rvalue ** 2), p=f(r.pvalue), se_slope=f(r.stderr), se_intercept=f(r.intercept_stderr),
                slope_ci=[f(r.slope - tq * r.stderr), f(r.slope + tq * r.stderr)], intercept_ci=[f(r.intercept - tq * r.intercept_stderr), f(r.intercept + tq * r.intercept_stderr)], n=n, t=f(r.slope / r.stderr) if r.stderr > 0 else None)

def contingency(t):
    a, b = t[0]; c, d = t[1]; T = np.array([[c, d], [a, b]])   # Drug first: Tally's odds ratio is Drug against Vehicle
    out = dict(table=t, n=int(a + b + c + d))
    out['fisher_p'] = f(stats.fisher_exact(T).pvalue)
    try:
        orr = stats.contingency.odds_ratio(T, kind='conditional'); ci = orr.confidence_interval(0.95); out['or_conditional'] = f(orr.statistic); out['or_conditional_ci'] = [f(ci.low), f(ci.high)]
    except Exception: pass
    try:
        ors = stats.contingency.odds_ratio(T, kind='sample'); out['or_sample'] = f(ors.statistic)
    except Exception: pass
    z = stats.norm.ppf(0.975)
    if min(a, b, c, d) > 0:   # Woolf's logit interval for the sample odds ratio
        h = z * math.sqrt(1 / a + 1 / b + 1 / c + 1 / d); orr0 = (c * b) / (d * a); out['or_woolf_ci'] = [f(orr0 * math.exp(-h)), f(orr0 * math.exp(h))]
    if min(a, b, c, d) == 0:   # Haldane-Anscombe: 0.5 added to every cell when one is zero
        A2, B2, C2, D2 = a + .5, b + .5, c + .5, d + .5; o2 = (C2 * B2) / (D2 * A2); h = z * math.sqrt(1 / A2 + 1 / B2 + 1 / C2 + 1 / D2)
        out['or_haldane'] = f(o2); out['or_haldane_ci'] = [f(o2 * math.exp(-h)), f(o2 * math.exp(h))]
    n1, n2 = a + b, c + d
    if n1 and n2:
        def wil(x, n):
            p = x / n; den = 1 + z * z / n; cen = (p + z * z / (2 * n)) / den; hh = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den; return cen - hh, cen + hh
        p1, p2 = a / n1, c / n2; l1, u1 = wil(a, n1); l2, u2 = wil(c, n2); D = p2 - p1   # Newcombe (1998) method 10, Drug minus Vehicle
        out['rd'] = f(D); out['rd_ci'] = [f(D - math.sqrt((p2 - l2) ** 2 + (u1 - p1) ** 2)), f(D + math.sqrt((u2 - p2) ** 2 + (p1 - l1) ** 2))]
        if a > 0 and c > 0:   # Katz log interval for the risk ratio
            rr = p2 / p1; h = z * math.sqrt(1 / c - 1 / n2 + 1 / a - 1 / n1); out['rr'] = f(rr); out['rr_ci'] = [f(rr * math.exp(-h)), f(rr * math.exp(h))]
    rs = np.array(t).sum(1); cs = np.array(t).sum(0)
    if (rs > 0).all() and (cs > 0).all():
        for y in [True, False]:
            r = stats.chi2_contingency(np.array(t), correction=y); out['chi2' + ('_yates' if y else '')] = f(r.statistic); out['chi2_p' + ('_yates' if y else '')] = f(r.pvalue)
        ex = stats.contingency.expected_freq(np.array(t)); out['expected_min'] = f(ex.min()); out['expected_share_below5'] = f((ex < 5).mean())
    return out

def newcombe_paired(a, b, c, d, z=1.959963984540054):
    """Newcombe (1998) method 10: the difference of paired proportions p2 - p1, from Wilson score limits of each margin"""
    n = a + b + c + d
    def wilson(x, n):
        p = x / n; den = 1 + z * z / n; cen = (p + z * z / (2 * n)) / den; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den; return cen - h, cen + h
    p1, p2 = (a + b) / n, (a + c) / n; l1, u1 = wilson(a + b, n); l2, u2 = wilson(a + c, n); D = p2 - p1
    A = (a + b) * (c + d) * (a + c) * (b + d)
    if A == 0: phi = 0.0
    else:
        B = a * d - b * c; C = (B - n / 2) if B > n / 2 else (0 if B >= 0 else B); phi = C / math.sqrt(A)
    dl = math.sqrt(max(0, (p2 - l2) ** 2 - 2 * phi * (p2 - l2) * (u1 - p1) + (u1 - p1) ** 2))
    du = math.sqrt(max(0, (u2 - p2) ** 2 - 2 * phi * (u2 - p2) * (p1 - l1) + (p1 - l1) ** 2))
    return D, [D - dl, D + du]

def mcnemar(pairs):
    p = np.asarray(pairs, int); a = int(((p[:, 0] == 1) & (p[:, 1] == 1)).sum()); b = int(((p[:, 0] == 1) & (p[:, 1] == 0)).sum())
    c = int(((p[:, 0] == 0) & (p[:, 1] == 1)).sum()); d = int(((p[:, 0] == 0) & (p[:, 1] == 0)).sum())
    out = dict(bothYes=a, yesOnlyGroup1=b, yesOnlyGroup2=c, bothNo=d)
    if b + c > 0:
        out['p_exact'] = f(stats.binomtest(c, b + c).pvalue)
        ci = stats.binomtest(c, b + c).proportion_ci(0.95, method='exact')
        if b > 0: out['or'] = f(c / b)
        lo, hi = ci.low, ci.high; out['or_ci'] = [f(lo / (1 - lo)) if lo < 1 else None, f(hi / (1 - hi)) if hi < 1 else None]
    D, ci = newcombe_paired(a, b, c, d); out['diff'] = f(D); out['diff_ci'] = [f(ci[0]), f(ci[1])]
    return out

def survival(rows, names):
    import statsmodels.api as sm
    g = np.array([names.index(r['g']) for r in rows]); t = np.array([r['t'] for r in rows], float); e = np.array([r['e'] for r in rows], int)
    out = {}
    try:
        r = stats.logrank(stats.CensoredData(uncensored=t[(g == 0) & (e == 1)], right=t[(g == 0) & (e == 0)]), stats.CensoredData(uncensored=t[(g == 1) & (e == 1)], right=t[(g == 1) & (e == 0)]))
        out['logrank_chi2'] = f(r.statistic ** 2); out['logrank_p'] = f(r.pvalue)
    except Exception as ex: out['logrank_error'] = str(ex)
    # observed and expected events per group, by hand
    O = [int(e[g == j].sum()) for j in (0, 1)]; E = [0.0, 0.0]
    for tt in np.unique(t[e == 1]):
        risk = t >= tt; dd = ((t == tt) & (e == 1)); nr = risk.sum(); dn = dd.sum()
        for j in (0, 1): E[j] += dn * (risk & (g == j)).sum() / nr
    out['observed'] = O; out['expected'] = [f(x) for x in E]
    try:
        m = sm.PHReg(t, g.reshape(-1, 1).astype(float), status=e, ties='efron').fit(disp=0)
        out['hr_efron'] = f(math.exp(m.params[0])); out['cox_coef'] = f(m.params[0]); out['cox_se'] = f(m.bse[0])
        mb = sm.PHReg(t, g.reshape(-1, 1).astype(float), status=e, ties='breslow').fit(disp=0); out['hr_breslow'] = f(math.exp(mb.params[0]))
    except Exception as ex: out['cox_error'] = str(ex)
    return out

def fourpl(pairs):
    p = np.asarray(pairs, float); x, y = p[:, 0], p[:, 1]
    def model(th, x): b, c, d, le = th; return c + (d - c) / (1 + np.exp(b * (np.log(x) - le)))
    best = None
    lx = np.log(x)
    for b0 in [-3, -1, -0.5, 0.5, 1, 3]:
        for le0 in np.quantile(lx, [0.25, 0.5, 0.75]):
            th0 = [b0, y.min(), y.max(), le0]
            try:
                r = optimize.least_squares(lambda th: model(th, x) - y, th0, method='lm', xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=20000)
                rss = float((r.fun ** 2).sum())
                if best is None or rss < best[1] - 1e-12: best = (r.x, rss)
            except Exception: pass
    if best is None: return dict(error='no fit')
    b, c, d, le = best[0]
    if b > 0 and False: pass
    return dict(b=f(b), c=f(c), d=f(d), e=f(math.exp(le)), rss=f(best[1]), sigma=f(math.sqrt(best[1] / (len(x) - 4))), df=len(x) - 4)

def nested(rows, names, reps):
    from collections import OrderedDict
    mice = OrderedDict()
    for r in rows: mice.setdefault((r['g'], r['cage'], r['mouse']), []).append(r['y'])
    cages = OrderedDict()
    for (g, c, mo), v in mice.items(): cages.setdefault((g, c), []).append(float(np.mean(v)))
    means = [[float(np.mean(v)) for (g, c), v in cages.items() if g == nm] for nm in names]
    # the cage mean of every reading (no mouse level), the other convention
    cr = OrderedDict()
    for r in rows: cr.setdefault((r['g'], r['cage']), []).append(r['y'])
    means_rows = [[float(np.mean(v)) for (g, c), v in cr.items() if g == nm] for nm in names]
    return dict(cageMeans=means, cageMeansOfRows=means_rows, welch=two_group(means[0], means[1], False), student=two_group(means[0], means[1], True),
                welch_rows=two_group(means_rows[0], means_rows[1], False), student_rows=two_group(means_rows[0], means_rows[1], True))

def centred(s):
    """the data shifted by one constant K near their median (exact in floating point by Sterbenz's lemma for values within a factor of 2
    of K), so sums of squares at large offsets (1e9 with a spread of 1e-3) keep their digits; every statistic compared is shift-invariant
    except the regression intercept, which gets K back"""
    t = json.loads(json.dumps(s['truth'])); i = s['id']; vals = []
    def grab(x):
        if isinstance(x, (int, float)) and not isinstance(x, bool): vals.append(x)
        elif isinstance(x, list): [grab(y) for y in x]
    if 'groups' in t: grab(t['groups'])
    elif i in ('pairedt', 'wilcoxon', 'blandaltman'): grab(t['pairs'])
    elif i in ('onesample', 'wilcoxon1'): grab(t['x'])
    elif i in ('rmanova', 'friedman'): grab(t['rows'])
    elif i == 'twoway' or s['family'] == 'nested': vals = [r['y'] for r in t['rows']]
    elif i in ('pearson', 'regression'): vals = [p[1] for p in t['pairs']]
    if not vals: return t, 0.0
    K = float(np.median(vals))
    if abs(K) < 1e3 * (float(np.std(vals)) + 1e-300): return t, 0.0
    sub = lambda x: x - K
    if 'groups' in t: t['groups'] = [[sub(v) for v in g] for g in t['groups']]
    elif i in ('pairedt', 'wilcoxon', 'blandaltman'): t['pairs'] = [[sub(a), sub(b)] for a, b in t['pairs']]
    elif i in ('onesample', 'wilcoxon1'): t['x'] = [sub(v) for v in t['x']]; t['mu'] = sub(t['mu'])
    elif i in ('rmanova', 'friedman'): t['rows'] = [[sub(v) for v in r] for r in t['rows']]
    elif i == 'twoway' or s['family'] == 'nested': t['rows'] = [dict(r, y=sub(r['y'])) for r in t['rows']]
    elif i in ('pearson', 'regression'): t['pairs'] = [[a, sub(b)] for a, b in t['pairs']]
    return t, K

def ref(s):
    i = s['id']; t, K = centred(s)
    r = _ref(s, i, t)
    if K and i == 'regression' and 'intercept' in r and r['intercept'] is not None:
        r['intercept'] = f(r['intercept'] + K); r['intercept_ci'] = [f(x + K) for x in r['intercept_ci']]
    if K: r['centredBy'] = K
    return r

def _ref(s, i, t):
    try:
        if i in ('welch', 'student') and s['family'] == 'nested': return nested(t['rows'], t['names'], t.get('reps'))
        if i == 'welch': return two_group(*_two(t), pooled=False)
        if i == 'student': return two_group(*_two(t), pooled=True)
        if i == 'mannwhitney': return mann_whitney(*_two(t))
        if i == 'pairedt':
            p = np.asarray(t['pairs'], float).reshape(-1, 2); return one_sample_t(p[:, 1] - p[:, 0], 0.0) | dict(n=len(p))
        if i == 'wilcoxon':
            p = np.asarray(t['pairs'], float).reshape(-1, 2); return signed_rank(p[:, 1] - p[:, 0])
        if i == 'blandaltman': return bland_altman(t['pairs'])
        if i == 'onesample': return one_sample_t(t['x'], t['mu'])
        if i == 'wilcoxon1': return signed_rank(np.asarray(t['x'], float) - t['mu'])
        if i == 'welchanova': return welch_anova(t['groups'])
        if i == 'anova': return classic_anova(t['groups'])
        if i == 'kruskal': return kruskal_dunn(t['groups'])
        if i == 'twoway': return two_way(t['rows'])
        if i == 'rmanova': return rm_anova(t['rows'])
        if i == 'friedman': return friedman(t['rows'])
        if i == 'pearson': return pearson(t['pairs'])
        if i == 'spearman': return spearman(t['pairs'])
        if i == 'regression': return regression(t['pairs'])
        if i in ('fisher', 'chisq'): return contingency(t['table'])
        if i == 'mcnemar': return mcnemar(t['pairs'])
        if i == 'kaplanmeier': return survival(t['rows'], t['names'])
        if i == 'fourpl': return fourpl(t['pairs'])
    except Exception as ex:
        return dict(error=type(ex).__name__ + ': ' + str(ex))
    return dict(error='no reference for ' + i)

def _two(t): return t['groups'][0], t['groups'][1]

if __name__ == '__main__':
    sc = json.load(open(sys.argv[1]))
    out = {'versions': {'python': sys.version.split()[0], 'numpy': np.__version__, 'scipy': __import__('scipy').__version__, 'statsmodels': __import__('statsmodels').__version__}, 'refs': {}}
    for s in sc['scenarios']: out['refs'][s['key']] = ref(s)
    out['hash'] = sc['hash']
    json.dump(out, open(sys.argv[2], 'w'), indent=0, sort_keys=True)
