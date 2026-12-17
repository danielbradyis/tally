"""Independent reference for engine/results/samplesize-other.mjs (plan-novice L3b, 10 Dec 2026).
SciPy and statsmodels only; none of the engine's code is used. Run from tally/:
  python3 engine/results/test/samplesize-other.ref.py > engine/results/test/samplesize-other.ref.out
Cases: samplesize-other.cases.json. Written after the engine's answers (samplesize-other.engine.json) were committed.
Output: samplesize-other.ref.json (perGroup, total per case, whole numbers) and a text table on stdout.
"""
import json, math, os, sys
import numpy as np
from scipy import stats, integrate, optimize
from statsmodels.stats.power import TTestIndPower, TTestPower, FTestAnovaPower

here = os.path.dirname(os.path.abspath(__file__))
cases = json.load(open(os.path.join(here, 'samplesize-other.cases.json')))
zq = stats.norm.ppf
Phi = stats.norm.cdf
ARE = 108 / 125


def whole(at, want, lo=1):
    n = lo
    while at(n) < want:
        n += 1 if n < 200 else max(1, n // 100)
    # step back in case the coarse step overshot
    while n - 1 >= lo and at(n - 1) >= want:
        n -= 1
    return n


def rank_min_n(alpha_each):
    n = 2
    while 2 / math.comb(2 * n, n) > alpha_each:
        n += 1
    return n


def rank2(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    sd, diff, k = c['sd'], c['difference'], c.get('k', 2)
    m = c.get('m', 1)
    if m > 1:
        sd = sd * math.sqrt((1 + (m - 1) * c['icc']) / m)
    d = diff / sd
    pairs = k * (k - 1) / 2
    if k == 2:
        n = TTestIndPower().solve_power(effect_size=d, alpha=a / pairs, power=pw, ratio=1, alternative='two-sided')
    else:
        tot = FTestAnovaPower().solve_power(effect_size=d / math.sqrt(2 * k), alpha=a, power=pw, k_groups=k)
        n = tot / k
    per = max(rank_min_n(a / pairs), math.ceil(n / ARE - 1e-9))
    return per, per * k


def spearman(c):
    a, pw, r = c.get('alpha', .05), c.get('power', .8), c['r']
    zc = zq(1 - a / 2)

    def pwr(n):
        m = math.atanh(r) * math.sqrt(n - 3)
        v = math.sqrt(1 + r * r / 2)
        return Phi((abs(m) - zc) / v) + Phi((-abs(m) - zc) / v)
    n = whole(pwr, pw, 4)
    return n, n


def poisson_n1(r1, r2, t, phi, a, pw, k=1.0):
    V = phi * (1 / (t * r1) + 1 / (k * t * r2))
    eff = abs(math.log(r2 / r1))
    zc = zq(1 - a / 2)

    def pwr(n):
        mm = eff * math.sqrt(n / V)
        return Phi(mm - zc) + Phi(-mm - zc)
    return pwr, V


def counts(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    r1 = c['rate1']
    r2 = c['rate2'] if 'rate2' in c else r1 * c['rateRatio']
    pwr, V = poisson_n1(r1, r2, c.get('exposure', 1), c.get('dispersion', 1), a, pw)
    n = whole(pwr, pw, 1)
    return n, 2 * n


def cohen_w(p):
    p = np.array(p, float)
    p /= p.sum()
    e = np.outer(p.sum(1), p.sum(0))
    return math.sqrt(((p - e) ** 2 / e).sum()), (p.shape[0] - 1) * (p.shape[1] - 1), p.shape


def chisq(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    if 'probs' in c:
        w, df, (rows, cols) = cohen_w(c['probs'])
    else:
        w, rows, cols = c['w'], c['rows'], c['cols']
        df = (rows - 1) * (cols - 1)
    crit = stats.chi2.isf(a, df)
    n = whole(lambda n: stats.ncx2.sf(crit, df, n * w * w), pw, 2)
    per = math.ceil(n / rows - 1e-9)
    return per, per * rows


def survival_k(c):
    a, pw, k = c.get('alpha', .05), c.get('power', .8), c['k']
    if 'hazardRatios' in c:
        hr = c['hazardRatios']
    else:
        hr = [1] + [c['hazardRatio']] * (k - 1)
    p = np.ones(k) / k
    lh = np.log(hr)
    v = (p * (lh - (p * lh).sum()) ** 2).sum()
    df = k - 1
    crit = stats.chi2.isf(a, df)
    D = whole(lambda d: stats.ncx2.sf(crit, df, d * v), pw, 2)
    # exact root, as the engine divides the continuous number
    Dx = optimize.brentq(lambda d: stats.ncx2.sf(crit, df, d * v) - pw, 1e-3, 1e5)
    share = np.mean([1 - (1 - c['controlDead']) ** h for h in hr]) if 'controlDead' in c else c['eventShare']
    per = math.ceil(Dx / share / k - 1e-9)
    return per, per * k, D


def nph_delay(c):
    """Piecewise exponential (delay), uniform entry over A, loss at eta, 1:1, log-rank on time since entry.
    Mean per sqrt(N): int y0 y1 / (y0 + y1) (h1 - h0); variance int y0 y1 (d0 + d1) / (y0 + y1)^2 with d_g = y_g h_g."""
    a, pw = c.get('alpha', .05), c.get('power', .8)
    A, T, eta, hr, delay = c['accrual'], c['duration'], c.get('dropoutHazard', 0), c['hazardRatio'], c.get('delay', 0)
    if 'controlHazard' in c:
        h0c = c['controlHazard']
    else:  # the overall share with the event over T (1:1): 1 - (exp(-h T) + exp(-h HR T)) / 2 = share, with no delay
        h0c = optimize.brentq(lambda h: 1 - (math.exp(-h * T) + math.exp(-h * hr * T)) / 2 - c['eventShare'], 1e-9, 50 / T)

    def S(s, h1):  # survival
        base = h0c * min(s, delay) + (h0c * h1) * max(0.0, s - delay)
        return math.exp(-base)

    def haz(s, h1):
        return h0c if s < delay else h0c * h1

    def f(s, which):
        seen = min(1.0, (T - s) / A) if A > 0 else 1.0
        return seen * math.exp(-eta * s)

    def y(s, h1):
        return 0.5 * f(s, 0) * S(s, h1)
    def integ(fun):
        pts = [delay]
        return integrate.quad(fun, 0, T, points=pts, limit=400)[0]
    def m_(s):
        y0, y1 = y(s, 1.0), y(s, hr)
        return y0 * y1 / (y0 + y1) * (haz(s, hr) - haz(s, 1.0))
    def v_(s):
        y0, y1 = y(s, 1.0), y(s, hr)
        return y0 * y1 / (y0 + y1) ** 2 * (y0 * haz(s, 1.0) + y1 * haz(s, hr))
    mean, var = integ(m_), integ(v_)
    zc = zq(1 - a / 2)
    def pwr(N):
        z = abs(mean) * math.sqrt(N) / math.sqrt(var)
        return Phi(z - zc) + Phi(-z - zc)
    N = whole(pwr, pw, 4)
    per = math.ceil(N / 2 - 1e-9)
    ev = N * integ(lambda s: y(s, 1.0) * haz(s, 1.0) + y(s, hr) * haz(s, hr))
    return per, 2 * per, N, ev


def lachin_foulkes(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    lc = c['controlHazard'] if 'controlHazard' in c else math.log(2) / c['controlMedian']
    hr, R, T, eta = c['hazardRatio'], c['accrual'], c['duration'], c.get('dropoutHazard', 0)
    lt = lc * hr

    def psi(l):
        g = l + eta
        return l / g * (1 - (math.exp(-g * (T - R)) - math.exp(-g * T)) / (g * R))
    phi = lambda l: 1 / psi(l)
    Qc = Qt = .5
    lbar = Qc * lc + Qt * lt
    zA, zB = zq(1 - a / 2), zq(pw)
    N = (zA * math.sqrt(phi(lbar) * (1 / Qc + 1 / Qt)) + zB * math.sqrt(phi(lc) / Qc + phi(lt) / Qt)) ** 2 / math.log(hr) ** 2
    nC = math.ceil(N * Qc - 1e-9)
    return nC, 2 * nC


def tost_power(n1, n2, diff, lo, up, sd, a, paired=False):
    if paired:
        df, aa = n1 - 1, math.sqrt(1 / n1)
    else:
        df, aa = n1 + n2 - 2, math.sqrt(1 / n1 + 1 / n2)
    se = sd * aa
    tc = stats.t.isf(a, df)
    # P(T1 > tc, T2 < -tc), T1 = (xbar - lo)/se_hat, T2 = (xbar - up)/se_hat; xbar ~ N(diff, se), se_hat = se * W,  W = sqrt(chi2_df / df)
    def g(w):
        dens = stats.chi.pdf(w * math.sqrt(df), df) * math.sqrt(df)
        return dens * max(0.0, Phi((up - diff) / se - tc * w) - Phi((lo - diff) / se + tc * w))
    wmax = ((up - lo) / se) / (2 * tc)
    if wmax <= 0:
        return 0.0
    return integrate.quad(g, 0, min(wmax, 10), limit=200)[0]


def equivalence(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    paired = c.get('layout') == 'paired'
    sd, mg, diff = c['sd'], c['margin'], c.get('diff', 0)
    n = whole(lambda n: tost_power(n, n, diff, -mg, mg, sd, a, paired), pw, 2)
    return n, (n if paired else 2 * n)


def noninf(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    d = (c.get('diff', 0) + c['margin']) / c['sd']
    n = TTestIndPower().solve_power(effect_size=d, alpha=a / 2, power=pw, ratio=1, alternative='larger')
    n = math.ceil(n - 1e-9)
    # statsmodels returns a continuous n; the whole n is the smallest with power >= target
    while TTestIndPower().power(effect_size=d, nobs1=n - 1, alpha=a / 2, ratio=1, alternative='larger') >= pw:
        n -= 1
    while TTestIndPower().power(effect_size=d, nobs1=n, alpha=a / 2, ratio=1, alternative='larger') < pw:
        n += 1
    return n, 2 * n


def kappa(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    k0, k1, p = c['kappa0'], c['kappa1'], c['prevalence']
    q = 1 - p

    def P(k):
        return np.array([p * p + p * q * k, 2 * p * q * (1 - k), q * q + p * q * k])
    P0, P1 = P(k0), P(k1)
    S = ((P1 - P0) ** 2 / P0).sum()
    crit = stats.chi2.isf(a, 1)
    n = whole(lambda n: stats.ncx2.sf(crit, 1, n * S), pw, 2)
    return n, n


def deff(m, icc, cv):
    return 1 + ((cv * cv + 1) * m - 1) * icc if cv > 0 else 1 + (m - 1) * icc


# holders designs (l3h round 2): a two-sample t test on holder-level shares or mean counts, df 2 (c - 1), noncentrality
# |difference| / sqrt(2 V / c), V the mean over the arms of the variance of one holder's value: p (1 - p) DE / m (shares),
# rate x dispersion / exposure x DE / m (counts) (Donner and Klar 2000; Hayes and Moulton 2009, ch. 7); exact noncentral t (SciPy nct)
def holders_t(diff, V, a, pw):
    def p_(c):
        df = 2 * c - 2; nc = abs(diff) / math.sqrt(2 * V / c); t = stats.t.ppf(1 - a / 2, df)
        return 1 - stats.nct.cdf(t, df, nc) + stats.nct.cdf(-t, df, nc)
    return next(c for c in range(2, 100000) if p_(c) >= pw)


def cluster_prop(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    p1, p2, m = c['p1'], c['p2'], c['m']
    V = (p1 * (1 - p1) + p2 * (1 - p2)) / 2 * deff(m, c['icc'], c.get('sizeCv', 0)) / m
    per = holders_t(p1 - p2, V, a, pw)
    return per, 2 * per


def cluster_counts(c):
    a, pw = c.get('alpha', .05), c.get('power', .8)
    r1, r2, m = c['rate1'], c['rate2'], c['m']
    V = (r1 + r2) / 2 * c.get('dispersion', 1) / c.get('exposure', 1) * deff(m, c['icc'], c.get('sizeCv', 0)) / m
    per = holders_t(r1 - r2, V, a, pw)
    return per, 2 * per


FN = {'rank2': rank2, 'spearman': spearman, 'counts': counts, 'chisq': chisq, 'survival_k': survival_k, 'survival_nph': nph_delay,
      'survival_accrual': lachin_foulkes, 'equivalence': equivalence, 'noninferiority': noninf, 'kappa': kappa,
      'cluster_prop': cluster_prop, 'cluster_counts': cluster_counts}
out = {}
for name, c in cases.items():
    r = FN[c['design']](c)
    out[name] = {'perGroup': r[0], 'total': r[1]}
    if c['design'] == 'survival_k':
        out[name]['events'] = r[2]
    if c['design'] == 'survival_nph':
        out[name]['nTotalExact'] = r[2]
        out[name]['events'] = r[3]
    print(name, out[name])
json.dump(out, open(os.path.join(here, 'samplesize-other.ref.json'), 'w'), indent=1)
print('scipy', __import__('scipy').__version__, 'statsmodels', __import__('statsmodels').__version__, file=sys.stderr)
