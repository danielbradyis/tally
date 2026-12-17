"""Reference for samplesize-means.mjs (L3a, 10 Dec 2026). Independent tool: SciPy noncentral t, F and F distributions, plus Monte Carlo
simulation of the test itself for the routes with no textbook closed form checked elsewhere (repeated measures, crossover, each-against-
control, Dunnett). Written without reading the engine's answers (they were committed first in samplesize-means.engine.json).
Run: python3 samplesize-means.ref.py > samplesize-means.ref.out   (writes samplesize-means.ref.json: per case perGroup and total).
Alpha 0.05 two-sided, power 0.8 throughout. Numbers: smallest whole n with power >= 0.8."""
import json, math, sys
import numpy as np
from scipy import stats as st

A, W = 0.05, 0.8
rng = np.random.default_rng(20261210)
REF, LOG = {}, []

def smallest(power, lo=2, hi=100000):
    n = lo
    while n < hi:
        if power(n) >= W:
            return n
        n += 1

def f_power(df1, df2, lam, a=A):
    return st.ncf.sf(st.f.isf(a, df1, df2), df1, df2, lam)

def t2_power(d, n1, n2, a=A):
    df = n1 + n2 - 2
    nc = d / math.sqrt(1 / n1 + 1 / n2)
    c = st.t.isf(a / 2, df)
    return st.nct.sf(c, df, nc) + st.nct.cdf(-c, df, nc)

def put(id, per, total, note=''):
    REF[id] = {'perGroup': per, 'total': total}
    LOG.append(f'{id}\tperGroup {per}\ttotal {total}\t{note}')

# ---- several groups ----
def anova_n(k, f):
    return smallest(lambda n: f_power(k - 1, k * n - k, f * f * k * n))
put('anova_f', n := anova_n(3, 0.25), 3 * n)
f = 1 / math.sqrt(2 * 4)                         # range 1 SD over 4 groups, the other means between
put('anova_range', n := anova_n(4, f), 4 * n, 'f = 1/sqrt(8)')
put('anova_bonf', n := smallest(lambda n: t2_power(1.0, n, n, A / 6)), 4 * n, 'six pairs, t each')
g = math.sqrt((1 + 4 * 0.2) / 5)                 # holder means: SD x sqrt(DE / m)
put('anova_holders', n := anova_n(3, 0.25 / g), 3 * n, 'holders, DE 1.8, m 5')
put('anova_convention', n := anova_n(3, 0.25), 3 * n, 'f 0.25')

# ---- many against one control ----
def dunnett_crit(t, df, reps=2_000_000):
    z0 = rng.standard_normal(reps)
    e = rng.standard_normal((reps, t))
    zi = (math.sqrt(0.5) * z0[:, None] + math.sqrt(0.5) * e)    # equal n: correlation 1/2 between contrasts
    s = np.sqrt(rng.chisquare(df, reps) / df)
    return float(np.quantile(np.abs(zi).max(axis=1) / s, 1 - A))

def dunnett_n(t, d):
    def power(n):
        df = n * (t + 1) - (t + 1)
        c = dunnett_crit(t, df)
        nc = d * math.sqrt(n / 2)
        return st.nct.sf(c, df, nc) + st.nct.cdf(-c, df, nc)
    return smallest(power, 2)
put('mvc_dunnett', n := dunnett_n(3, 1.0), 4 * n, 'Dunnett critical value by simulation (2e6 draws), marginal power by noncentral t')
put('mvc_dunnett_diff', n := dunnett_n(5, 2 / 3), 6 * n, 'difference 2, sd 3, 5 treatments')

def each_mc(k, d, n, reps=200_000):
    df = k * n - k
    c = st.t.isf(A / 2, df)
    ok = 0
    for _ in range(4):
        m = reps // 4
        y = rng.standard_normal((m, k, n)); y[:, 1:, :] += 0.0; y[:, 0, :] += d    # group 0 is the line, d above the controls
        mean = y.mean(axis=2); sp = np.sqrt(((y - mean[:, :, None]) ** 2).sum(axis=(1, 2)) / df)
        tt = (mean[:, :1] - mean[:, 1:]) / (sp[:, None] * math.sqrt(2 / n))
        ok += int(((tt > c).all(axis=1) | (tt < -c).all(axis=1)).sum())
    return ok / reps
# every treatment must differ from the control; the first nearby n whose simulated power reaches 0.8 (simulation error about 0.001)
n0 = 15
while each_mc(4, 1.0, n0) < W: n0 += 1
put('mvc_each', n0, 4 * n0, f'Monte Carlo 200000: power {each_mc(4, 1.0, n0):.4f} at n, {each_mc(4, 1.0, n0 - 1):.4f} at n-1')
put('mvc_bonf', n := smallest(lambda n: t2_power(1.0, n, n, A / 3)), 4 * n, 'alpha / 3, t each')

# ---- factorial ----
def fact_n(levels, df1, f):
    cells = math.prod(levels)
    return smallest(lambda n: f_power(df1, n * cells - cells, f * f * n * cells)), cells
n, c = fact_n([2, 3], 1, 0.25); put('factorial_main', n, n * c)
n, c = fact_n([2, 3], 2, 0.25); put('factorial_int', n, n * c)
def inter_n(D, s):
    return smallest(lambda n: f_power(1, 4 * n - 4, (D / s) ** 2 / (4 / n)))
put('interaction_2x2', n := inter_n(1, 1), 4 * n)
put('interaction_convention', n := inter_n(0.5, 1), 4 * n, 'difference of differences 0.5 SD: about four times the n of a main effect of 0.5 SD')

# ---- repeated measures: scipy noncentral F, and Monte Carlo of the repeated-measures ANOVA ----
def rm_f(effect, g, m, rho, f):
    w = m / (1 + (m - 1) * rho) if effect == 'between' else m / (1 - rho)
    d1 = {'time': m - 1, 'interaction': (g - 1) * (m - 1), 'between': g - 1}[effect]
    def power(n):
        N = g * n
        d2 = N - g if effect == 'between' else (N - g) * (m - 1)
        return f_power(d1, d2, f * f * N * w)
    return smallest(power, 2)

def rm_mc(effect, g, m, rho, f, n, reps=60_000):
    # balanced mixed ANOVA by sums of squares; marginal variance 1, compound symmetry
    cm = (np.arange(m) - (m - 1) / 2); cm = cm / math.sqrt((cm ** 2).mean())
    gm = (np.arange(g) - (g - 1) / 2); gm = gm / math.sqrt((gm ** 2).mean()) if g > 1 else np.zeros(1)
    if effect == 'time': mu = np.tile(f * cm, (g, 1))
    elif effect == 'between': mu = np.tile((f * gm)[:, None], (1, m))
    else:
        z = np.outer(gm, cm); mu = f * z / math.sqrt((z ** 2).mean())
    N = g * n; hit = 0
    for _ in range(reps // 20_000):
        r = 20_000
        y = mu[None, :, None, :] + math.sqrt(rho) * rng.standard_normal((r, g, n, 1)) + math.sqrt(1 - rho) * rng.standard_normal((r, g, n, m))
        gb = y.mean(axis=(2, 3)); tb = y.mean(axis=(1, 2)); cell = y.mean(axis=2); sub = y.mean(axis=3); gr = y.mean(axis=(1, 2, 3))
        ssT = N * ((tb - gr[:, None]) ** 2).sum(axis=1)
        ssG = m * n * ((gb - gr[:, None]) ** 2).sum(axis=1)
        ssGT = n * ((cell - gb[:, :, None] - tb[:, None, :] + gr[:, None, None]) ** 2).sum(axis=(1, 2))
        ssS = m * ((sub - gb[:, :, None]) ** 2).sum(axis=(1, 2))
        ssTot = ((y - gr[:, None, None, None]) ** 2).sum(axis=(1, 2, 3))
        ssE = ssTot - ssT - ssG - ssGT - ssS
        dfE = (N - g) * (m - 1)
        if effect == 'time': F, d1, d2 = (ssT / (m - 1)) / (ssE / dfE), m - 1, dfE
        elif effect == 'interaction': F, d1, d2 = (ssGT / ((g - 1) * (m - 1))) / (ssE / dfE), (g - 1) * (m - 1), dfE
        else: F, d1, d2 = (ssG / (g - 1)) / (ssS / (N - g)), g - 1, N - g
        hit += int((F > st.f.isf(A, d1, d2)).sum())
    return hit / reps

for id, eff, g, m, rho, f in [('repeated_time', 'time', 1, 4, 0.5, 0.25), ('repeated_inter', 'interaction', 2, 3, 0.6, 0.2), ('repeated_between', 'between', 2, 3, 0.5, 0.25)]:
    n = rm_f(eff, g, m, rho, f)
    put(id, n, n * g, f'MC power {rm_mc(eff, g, m, rho, f, n):.4f} at n, {rm_mc(eff, g, m, rho, f, n - 1):.4f} at n-1 (60000 reps, se 0.0016)')

def rm_contrast_n(m, rho, delta, sd, a):
    return smallest(lambda n: (lambda df, nc, c: st.nct.sf(c, df, nc) + st.nct.cdf(-c, df, nc))((n - 1) * (m - 1), delta * math.sqrt(n / (2 * (1 - rho))) / sd, st.t.isf(a / 2, (n - 1) * (m - 1))), 2)
put('repeated_two', n := rm_contrast_n(2, 0.5, 0.5, 1, A), n, 'paired t, dz = 0.5')
put('repeated_pairs', n := rm_contrast_n(4, 0.5, 0.5, 1, A / 6), n, 'pooled error df (n-1)(m-1), alpha / 6')

def rm_contrast_mc(n, m=4, rho=0.5, delta=0.5, a=A / 6, reps=100_000):
    mu = np.zeros(m); mu[0] = delta; dfE = (n - 1) * (m - 1); hit = 0
    y = mu[None, None, :] + math.sqrt(rho) * rng.standard_normal((reps, n, 1)) + math.sqrt(1 - rho) * rng.standard_normal((reps, n, m))
    tb = y.mean(axis=1); sb = y.mean(axis=2); gr = y.mean(axis=(1, 2))
    ssE = ((y - tb[:, None, :] - sb[:, :, None] + gr[:, None, None]) ** 2).sum(axis=(1, 2))
    t = (tb[:, 0] - tb[:, 1]) / np.sqrt(2 * ssE / dfE / n)
    return float((np.abs(t) > st.t.isf(a / 2, dfE)).mean())
LOG.append(f'repeated_pairs MC power {rm_contrast_mc(REF["repeated_pairs"]["perGroup"]):.4f} at n, {rm_contrast_mc(REF["repeated_pairs"]["perGroup"] - 1):.4f} at n-1 (100000 reps)')

# ---- crossover ----
def xo_n(t, delta, sdw, a, omnibus=False):
    s = t if t % 2 == 0 else 2 * t
    def power(n):
        N = s * n; df2 = (N - 2) * (t - 1)
        if omnibus:
            f = delta / (sdw * math.sqrt(2 * t))
            return f_power(t - 1, df2, N * t * f * f, a)
        c = st.t.isf(a / 2, df2); nc = delta * math.sqrt(N / 2) / sdw
        return st.nct.sf(c, df2, nc) + st.nct.cdf(-c, df2, nc)
    return smallest(power, 2), s
n, s = xo_n(2, 0.5, 1, A); put('crossover_2', n, n * s, 'AB/BA, t on df 2n-2, ncp delta sqrt(n) / sdw')
n, s = xo_n(3, 1, 1, A, True); put('crossover_3', n, n * s, 'Williams 6 sequences, omnibus F')
n, s = xo_n(4, 1, 1, A / 6); put('crossover_4_pairs', n, n * s, 'Williams 4 sequences, contrast at alpha / 6')

def xo_mc(seqs, effects, n, contrast=None, a=A, reps=30_000):
    t = len(effects); s = len(seqs); N = s * n
    rows = []   # (subject, period, treatment)
    for si, seq in enumerate(seqs):
        for i in range(n):
            subj = si * n + i
            for p, tr in enumerate(seq): rows.append((subj, p, tr))
    rows = np.array(rows)
    X = np.zeros((len(rows), N + (t - 1) + (t - 1)))
    X[np.arange(len(rows)), rows[:, 0]] = 1
    for p in range(1, t): X[rows[:, 1] == p, N + p - 1] = 1
    for tr in range(1, t): X[rows[:, 2] == tr, N + t - 1 + tr - 1] = 1
    Xr = X[:, :N + t - 1]
    mu = np.array(effects)[rows[:, 2]]
    pinv, pinvr = np.linalg.pinv(X), np.linalg.pinv(Xr)
    dfE = len(rows) - np.linalg.matrix_rank(X); hit = 0
    for _ in range(reps // 10_000):
        y = mu[None, :] + rng.standard_normal((10_000, len(rows))) + rng.standard_normal((10_000, N))[:, rows[:, 0]] * 3.0   # big subject effects
        b = y @ pinv.T; sse = ((y - b @ X.T) ** 2).sum(axis=1)
        if contrast is None:
            br = y @ pinvr.T; ssr = ((y - br @ Xr.T) ** 2).sum(axis=1)
            F = ((ssr - sse) / (t - 1)) / (sse / dfE); hit += int((F > st.f.isf(a, t - 1, dfE)).sum())
        else:
            # contrast between treatment 0 (the reference) and treatment `contrast`: its coefficient
            cov = np.linalg.inv(X.T @ X)[N + t - 1 + contrast - 1, N + t - 1 + contrast - 1]
            tt = b[:, N + t - 1 + contrast - 1] / np.sqrt(sse / dfE * cov)
            hit += int((np.abs(tt) > st.t.isf(a, dfE) * 0 + st.t.isf(a / 2, dfE)).sum())
    return hit / reps, dfE
w3 = [(0, 1, 2), (1, 2, 0), (2, 0, 1), (0, 2, 1), (2, 1, 0), (1, 0, 2)]
p1, d1 = xo_mc(w3, [-0.5, 0, 0.5], REF['crossover_3']['perGroup']); p0, _ = xo_mc(w3, [-0.5, 0, 0.5], REF['crossover_3']['perGroup'] - 1)
LOG.append(f'crossover_3 MC (OLS with subject, period, treatment; 30000 reps) power {p1:.4f} at n, {p0:.4f} at n-1, residual df {d1}')
w4 = [(0, 1, 3, 2), (1, 2, 0, 3), (2, 3, 1, 0), (3, 0, 2, 1)]
p1, d1 = xo_mc(w4, [0, 1, 0, 0], REF['crossover_4_pairs']['perGroup'], contrast=1, a=A / 6); p0, _ = xo_mc(w4, [0, 1, 0, 0], REF['crossover_4_pairs']['perGroup'] - 1, contrast=1, a=A / 6)
LOG.append(f'crossover_4_pairs MC contrast (delta 1, alpha/6) power {p1:.4f} at n, {p0:.4f} at n-1, residual df {d1}')
w2 = [(0, 1), (1, 0)]
p1, d1 = xo_mc(w2, [0, 0.5], REF['crossover_2']['perGroup'], contrast=1); p0, _ = xo_mc(w2, [0, 0.5], REF['crossover_2']['perGroup'] - 1, contrast=1)
LOG.append(f'crossover_2 MC power {p1:.4f} at n, {p0:.4f} at n-1, residual df {d1}')

# ---- nested and three levels: the t / F test on holder means, SD x sqrt(DE / m) ----
put('nested_2', n := anova_n(2, 0.25 / math.sqrt((1 + 4 * 0.2) / 5)), 2 * n, 'd 0.5 -> f 0.25, DE 1.8, m 5')
cv, m, icc = 0.4, 10, 0.1
de = 1 + ((cv * cv + 1) * m - 1) * icc
put('nested_3_cv', n := anova_n(3, (0.8 / math.sqrt(6)) / math.sqrt(de / m)), 3 * n, f'DE {de:.3f} (Eldridge, Ashby and Kerry 2006), f = d / sqrt(2k)')
de3 = 1 + (4 - 1) * 0.2 + 4 * (3 - 1) * 0.1
put('three_level', n := anova_n(2, 0.25 / math.sqrt(de3 / 12)), 2 * n, f'DE {de3} (Teerenstra 2008), 12 units a cluster')

# ---- regression ----
def reg_n(p, u, f2):
    return smallest(lambda n: f_power(u, n - p - 1, f2 * (u + (n - p - 1) + 1)), p + 2)
put('regression_f2', n := reg_n(3, 1, 0.15), n)
put('regression_slope', n := reg_n(1, 1, (0.5 * 2 / 2) ** 2), n, 'f2 = (slope sdX / sd)^2 = 0.25')

def pwr_r(n, r):
    tt = st.t.isf(A / 2, n - 2); rr = tt / math.sqrt(n - 2 + tt * tt)
    zr = math.atanh(r) + r / (2 * (n - 1))
    return st.norm.cdf((zr - math.atanh(rr)) * math.sqrt(n - 3)) + st.norm.cdf((-zr - math.atanh(rr)) * math.sqrt(n - 3))
put('partial_cor', n := smallest(lambda n: pwr_r(n, 0.3), 5) + 2, n, 'pwr.r.test formula, plus the 2 adjusted-for variables')

# ---- log scale and variances ----
sdl = math.sqrt(math.log(1 + 0.4 ** 2)); dl = math.log(1.5) / sdl
put('log_ratio', n := smallest(lambda n: t2_power(dl, n, n)), 2 * n, f'sd of log {sdl:.4f}')
n1 = smallest(lambda n: t2_power(dl, n, math.ceil(2 * n - 1e-9)))
put('log_ratio_alloc', n1, n1 + math.ceil(2 * n1 - 1e-9), 'n2 = 2 n1')

def var_power(n1, n2, rho):
    d1, d2 = n1 - 1, n2 - 1
    return st.f.sf(st.f.isf(A / 2, d1, d2) / rho, d1, d2) + st.f.cdf(st.f.ppf(A / 2, d1, d2) / rho, d1, d2)
put('variance', n := smallest(lambda n: var_power(n, n, 2.0)), 2 * n)
n1 = smallest(lambda n: var_power(n, math.ceil(2 * n - 1e-9), 4.0))
put('variance_alloc', n1, n1 + math.ceil(2 * n1 - 1e-9), 'SD ratio 2 = variance ratio 4, n2 = 2 n1')

print('\n'.join(LOG))
json.dump(REF, open(sys.argv[1] if len(sys.argv) > 1 else 'samplesize-means.ref.json', 'w'), indent=1)
