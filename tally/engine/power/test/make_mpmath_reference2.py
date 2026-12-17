# Dev only (needs mpmath). Writes mpmath_reference2.json: independent numbers for power.mjs additions.
#  - Lachin-Foulkes: P(event seen) by direct integration over the entry time (not the closed form), then N and power.
#  - TOST on the log scale for a 2 x 2 crossover: direct integration over the SD estimate.
#  - Noncentral F power with lambda = 0 equals alpha; regression power for a non-integer v.
import json
from mpmath import mp, mpf, quad, exp, log, sqrt, ncdf, ninf, inf, gamma, betainc, findroot, nsum, factorial, ceil
mp.dps = 30
out = {}
zq = lambda p: findroot(lambda x: ncdf(x) - p, 0)

def psi(l, eta, R, T):  # P(event seen) = mean over entry u in [0, R] of P(event before T - u, before dropout)
    s = l + eta
    f = lambda u: l / s * (1 - exp(-s * (T - u)))
    return quad(f, [0, R]) / R if R > 0 else f(0)

def lf(lc, hr, R, T, eta, ratio, alpha, power):
    lt = lc * hr; Qc = 1 / (1 + mpf(ratio)); Qt = 1 - Qc
    phi = lambda l: l * l / psi(l, eta, R, T)
    lbar = Qc * lc + Qt * lt
    zA, zB = zq(1 - alpha / 2), zq(power)
    N = (zA * sqrt(phi(lbar) * (1 / Qc + 1 / Qt)) + zB * sqrt(phi(lc) / Qc + phi(lt) / Qt)) ** 2 / (lc - lt) ** 2
    return N, phi, lbar, Qc, Qt, zA

def lf_power(N, lc, hr, R, T, eta, ratio, alpha):
    lt = lc * hr; Qc = 1 / (1 + mpf(ratio)); Qt = 1 - Qc
    phi = lambda l: l * l / psi(l, eta, R, T)
    lbar = Qc * lc + Qt * lt
    zA = zq(1 - alpha / 2)
    return ncdf((abs(lc - lt) * sqrt(N) - zA * sqrt(phi(lbar) * (1 / Qc + 1 / Qt))) / sqrt(phi(lc) / Qc + phi(lt) / Qt))

for key, args in {'lf.a': (mpf('0.1'), mpf('0.6'), 2, 5, mpf('0.02'), 1), 'lf.b': (mpf('0.3'), mpf('0.5'), 1, 3, mpf(0), 2), 'lf.c': (mpf('0.05'), mpf('0.7'), 3, 4, mpf('0.01'), 1)}.items():
    lc, hr, R, T, eta, ratio = args
    N, *_ = lf(lc, hr, R, T, eta, ratio, mpf('0.05'), mpf('0.8'))
    out[key + '.nExact'] = N
    out[key + '.psiControl'] = psi(lc, eta, R, T)
    out[key + '.powerAt300'] = lf_power(300, lc, hr, R, T, eta, ratio, mpf('0.05'))

def chi_w_pdf(w, df):  # density of w = sqrt(chi2_df / df)
    h = mpf(df) / 2
    return 2 * h ** h / gamma(h) * w ** (df - 1) * exp(-h * w * w)
def t_crit(alpha, df):
    cdf = lambda x: 1 - betainc(mpf(df) / 2, mpf(1) / 2, 0, df / (df + x * x), regularized=True) / 2
    return findroot(lambda x: cdf(x) - (1 - alpha), mpf(2))
def tost(diff, L, U, sd, a, df, alpha):
    tc = t_crit(alpha, df); sa = sd * a
    up, lo = (U - diff) / sa, (L - diff) / sa
    ws = (up - lo) / (2 * tc)
    g = lambda w: chi_w_pdf(w, df) * (ncdf(up - tc * w) - ncdf(lo + tc * w))
    pts = [0] + [ws * k / 8 for k in range(1, 9)]
    return quad(g, pts)
# crossover 2 x 2, 10 per sequence, CV 0.2, ratio 0.95, limits 0.8 to 1.25, alpha 0.05 per side
sdw = sqrt(log(1 + mpf('0.2') ** 2))
out['tost.crossover.n10.cv0.2'] = tost(log(mpf('0.95')), log(mpf('0.8')), log(mpf('1.25')), sdw, sqrt((mpf(1) / 10 + mpf(1) / 10) / 2), 18, mpf('0.05'))
out['tost.crossover.n7.9.cv0.35.alpha025'] = tost(log(mpf('1.05')), log(mpf('0.8')), log(mpf('1.25')), sqrt(log(1 + mpf('0.35') ** 2)), sqrt((mpf(1) / 7 + mpf(1) / 9) / 2), 14, mpf('0.025'))
out['tost.paired.n12.asym'] = tost(mpf('0.2'), mpf('-0.5'), mpf('1.0'), mpf('0.9'), sqrt(mpf(1) / 12), 11, mpf('0.05'))
out['tost.parallel.big'] = tost(mpf('0.3'), mpf('-1'), mpf('1'), mpf('1.5'), sqrt(mpf(2) / 600), 1198, mpf('0.025'))
json.dump({k: str(v) for k, v in out.items()}, open('mpmath_reference2.json', 'w'), indent=1)
print(json.dumps({k: str(v)[:20] for k, v in out.items()}, indent=1))
