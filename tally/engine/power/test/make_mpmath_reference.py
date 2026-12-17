# Exact reference values for power.test.mjs by mpmath (BSD, development only) at 30 digits, from the definitions:
# noncentral t as an integral over the chi variable, noncentral F as a Poisson mixture of incomplete betas,
# the "each control" probability as a double integral. Run: python3 make_mpmath_reference.py > mpmath_reference.json
import json
from mpmath import mp, mpf, quad, ncdf, npdf, betainc, gamma, exp, log, sqrt, findroot, inf, nsum, factorial, linspace
mp.dps = 30

def chi_pdf(s, df):  # density of S = sqrt(chi2_df / df)
    h = mpf(df) / 2
    return 2 * h**h / gamma(h) * s**(df - 1) * exp(-h * s * s)
def s_grid(df):
    sd = 1 / sqrt(2 * mpf(df))
    return [mpf(0)] + [1 + j * sd for j in range(-6, 13, 2) if 1 + j * sd > 0] + [1 + 40 * sd]
def nct_sf(c, df, delta):  # P((Z + delta) / S > c)
    return quad(lambda s: chi_pdf(s, df) * ncdf(delta - c * s), s_grid(df))
def t_crit(p_upper, df):
    f = lambda c: betainc(mpf(df) / 2, mpf(1) / 2, 0, df / (df + c * c), regularized=True) / 2 - p_upper
    return findroot(f, mpf(2))
def f_cdf(x, d1, d2):
    return betainc(mpf(d1) / 2, mpf(d2) / 2, 0, d1 * x / (d1 * x + d2), regularized=True)
def f_crit(alpha, d1, d2):
    return findroot(lambda x: 1 - f_cdf(x, d1, d2) - alpha, mpf(3))
def ncf_sf(x, d1, d2, lam):
    y = d1 * x / (d1 * x + d2)
    term = lambda j: exp(-lam / 2) * (lam / 2)**j / factorial(j) * betainc(mpf(d1) / 2 + j, mpf(d2) / 2, 0, y, regularized=True)
    return 1 - nsum(term, [0, inf])
def t_power(df, ncp, alpha, sides):
    c = t_crit(mpf(alpha) / sides, df)
    return nct_sf(c, df, ncp) + (nct_sf(c, df, -ncp) if sides == 2 else 0)
def each(d, nL, nC, alpha):  # both directions
    k = len(nC); df = nL + sum(nC) - k - 1
    lam = [sqrt(mpf(n) / (nL + n)) for n in nC]
    delta = [mpf(di) / sqrt(mpf(1) / nL + mpf(1) / n) for di, n in zip(d, nC)]
    c = t_crit(mpf(alpha) / 2, df)
    def side(sign):
        def inner(s):
            def g(x):
                p = npdf(x)
                for l, dl in zip(lam, delta):
                    p *= ncdf((sign * dl + l * x - c * s) / sqrt(1 - l * l))
                return p
            return quad(g, linspace(-10, 10, 11))
        return quad(lambda s: chi_pdf(s, df) * inner(s), s_grid(df))
    return side(1) + side(-1)

out = {}
out['t.two.d0.5.n64'] = t_power(126, mpf('0.5') * sqrt(32), '0.05', 2)
out['t.one.d0.9.n12'] = t_power(11, mpf('0.9') * sqrt(12), '0.05', 2)
out['t.paired.onesided.d0.45.n25'] = t_power(24, mpf('0.45') * sqrt(25), '0.05', 1)
v1, v2 = mpf(1) / 30, mpf(4) / 60
out['t.welch.d0.5.30.60.ratio2'] = t_power((v1 + v2)**2 / (v1**2 / 29 + v2**2 / 59), mpf('0.5') / sqrt(v1 + v2), '0.05', 2)
out['t.two.small.d2.n3'] = t_power(4, 2 * sqrt(mpf(3) / 2), '0.01', 2)
out['anova.k4.f0.25.n45'] = ncf_sf(f_crit(mpf('0.05'), 3, 176), 3, 176, mpf('0.0625') * 180)
out['anova.k3.f0.4.n15'] = ncf_sf(f_crit(mpf('0.05'), 2, 42), 2, 42, mpf('0.16') * 45)
lam = (mpf('1.3') / mpf('1.1'))**2 / (mpf(1) / 8 + mpf(1) / 12 + mpf(1) / 10 + mpf(1) / 15)
out['interaction.unequal'] = ncf_sf(f_crit(mpf('0.05'), 1, 41), 1, 41, lam)
out['interaction.n10.diff1.sd1.extra2'] = ncf_sf(f_crit(mpf('0.05'), 1, 34), 1, 34, mpf(10) / 4)
mp.dps = 18
out['each.k2'] = each([1, 1], 20, [20, 20], '0.05')
out['each.k2.unequal'] = each(['0.9', '1.2'], 12, [18, 9], '0.05')
out['each.k3'] = each([1, '0.8', '1.1'], 25, [25, 25, 25], '0.05')
print(json.dumps({k: mp.nstr(v, 17) for k, v in out.items()}, indent=1))
