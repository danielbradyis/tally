# Referee 3 for tally/engine/distributions R grid 2: the 15 cells known_differences.json pinned as
# 'unrefereed' (make_r2_referee.py gave no value: its nct integral and Lenth series disagreed, or it ran
# over 120 s). Each value is computed twice, by two independent routes, at 60 digits (mpmath):
#   nct cdf/sf, method A: integral over the chi variable S = sqrt(V/nu) of Phi(t s - delta) (or its
#     complement) times the chi density;  method B: integral over Z of phi(z) times a regularised
#     incomplete gamma, P(chi2_nu <= or >= nu (z + delta)^2 / t^2).
#   ncchi2 (df 2) cdf/sf, method A: Poisson mixture of central chi-squared tails, summed until the
#     remaining weight is below 1e-400;  method B: integral of the closed-form density
#     1/2 exp(-(x + lambda)/2) I0(sqrt(lambda x)) (df 2 only).
#   quantile/isf: root of log(tail(x)) = log(p) by mpmath findroot on method A, then method B is
#     evaluated at that root and must give p to 1e-25 relative (so the root holds to about 1e-25 / x f(x) / p).
# Each cell must agree between methods to 1e-25 relative, or the script stops.
# Run: python3 test/make_referee_3.py   (writes test/referee_3.json; about 2 minutes)
import json, os
from mpmath import mp, mpf, quad, ncdf, npdf, gammainc, besseli, exp, log, sqrt, gamma, findroot, nstr, inf, linspace
mp.dps = 60
here = os.path.dirname(os.path.abspath(__file__))
TOL = mpf(10) ** -25

def chi_pdf(s, v):   # density of S = sqrt(chi2_v / v)
    return 2 * (v / 2) ** (v / 2) / gamma(v / 2) * s ** (v - 1) * exp(-v * s * s / 2)

def pieces(f, a, b):
    # Integrate f over [a, b]. Every integrand here is unimodal and spans hundreds of orders of
    # magnitude, so: locate its peak on a 400-point grid (refined until the peak spans 50 points), keep the range where f is above 1e-60 of the
    # peak (the rest adds under 1e-55 relative: f falls monotonically away from the peak), integrate that
    # by bisection until mpmath's error estimate on every piece is below its share of 1e-32 of the total.
    # (A fixed number of pieces is not safe: on these peaked integrands a single tanh-sinh call was 4e-14
    # off at nct_cdf(-20, 200, 10) and Gauss-Legendre 1e-5 off at nct_cdf(-20, 5, 30); in both cases
    # mpmath's error estimate flagged it, and a 4000-point Simpson rule confirmed the corrected value.)
    lo, hi = mpf(a), mpf(b)
    while True:   # narrow the window until the part above the cut spans at least 50 grid points
        xs = linspace(lo, hi, 400)
        fs = [f(x) for x in xs]
        k = max(range(400), key=lambda i: fs[i])
        cut = fs[k] * mpf(10) ** -60
        i = k
        while i > 0 and fs[i] > cut: i -= 1
        j = k
        while j < 399 and fs[j] > cut: j += 1
        lo, hi = xs[max(i - 1, 0)], xs[min(j + 1, 399)]
        if j - i >= 50: break
    top, L, f0 = fs[k], hi - lo, f
    # mpmath's error estimate has an absolute floor near 10^-dps: map the window to [0, 1] and scale the peak to 1
    f = lambda u: f0(lo + L * u) / top
    rough = sum(quad(f, [u, w]) for u, w in zip(linspace(0, 1, 17)[:-1], linspace(0, 1, 17)[1:]))
    tol = abs(rough) * mpf(10) ** -32
    def adapt(u, w, depth):   # split until mpmath's own error estimate is below its share of tol
        r, e = quad(f, [u, w], error=True)
        if e <= tol * (w - u): return r
        assert depth < 40, ('quadrature not converged', nstr(u, 10), nstr(w, 10))
        m = (u + w) / 2
        return adapt(u, m, depth + 1) + adapt(m, w, depth + 1)
    return adapt(mpf(0), mpf(1), 0) * top * L

def nct_A(t, v, d, side):  # side 0: P(T <= t), side 1: P(T > t)
    t, v, d = mpf(t), mpf(v), mpf(d)
    f = (lambda s: ncdf(t * s - d) * chi_pdf(s, v)) if side == 0 else (lambda s: ncdf(d - t * s) * chi_pdf(s, v))
    return pieces(f, 0, 60)   # S above 60 has chi density below e^-(1800 v)

def nct_B(t, v, d, side):
    t, v, d = mpf(t), mpf(v), mpf(d)
    c = lambda z: v * (z + d) ** 2 / t ** 2
    lowg = lambda z: gammainc(v / 2, 0, c(z) / 2, regularized=True)   # P(chi2_v <= c)
    upg = lambda z: gammainc(v / 2, c(z) / 2, inf, regularized=True)  # P(chi2_v >= c)
    if t < 0 and side == 0:   # T <= t < 0  iff  Z + d < 0 and S <= |Z + d| / |t|
        return pieces(lambda z: npdf(z) * lowg(z), -d - 60, -d)
    if t > 0 and side == 1:   # T > t > 0  iff  Z + d > 0 and S < (Z + d) / t
        return pieces(lambda z: npdf(z) * lowg(z), -d, 60)
    if t > 0 and side == 0:   # T <= t  iff  Z + d <= 0, or Z + d > 0 and S >= (Z + d) / t
        return ncdf(-d) + pieces(lambda z: npdf(z) * upg(z), -d, 60)
    raise ValueError('case not needed')

def pois_w(j, m): return exp(-m + j * log(m) - mp.loggamma(j + 1))

def ncchi2_A(x, v, lam, side):   # Poisson mixture, both tails summed directly
    x, v, m, s, j = mpf(x), mpf(v), mpf(lam) / 2, mpf(0), 0
    while True:
        w = pois_w(j, m)
        k = v / 2 + j
        s += w * (gammainc(k, 0, x / 2, regularized=True) if side == 0 else gammainc(k, x / 2, inf, regularized=True))
        if j > m and w < mpf(10) ** -400: return s
        j += 1

def ncchi2_B(x, v, lam, side):   # df 2 only: integral of the Bessel density
    assert v == 2
    x, lam = mpf(x), mpf(lam)
    f = lambda u: exp(-(u + lam) / 2) * besseli(0, sqrt(lam * u)) / 2
    if side == 0: return pieces(f, 0, x)
    return pieces(f, x, x + 4000)

FUN = {'nct': (nct_A, nct_B), 'ncchi2': (ncchi2_A, ncchi2_B)}

def check(a, b, what):
    gap = abs(a - b) / abs(b)
    assert gap <= TOL, (what, nstr(a, 25), nstr(b, 25))
    return gap

# The 15 cells; starts are Tally's and R's answers (R 4.6.2), used only to seed the root search.
CELLS = [
    {"fn": "nct_cdf", "args": [-20, 200, 10], "starts": [2.2758684251532036e-115, 1.333377852574813e-13]},
    {"fn": "nct_sf", "args": [40, 200, 10], "starts": [1.1499168913907938e-50, 6.895595205946847e-13]},
    {"fn": "nct_sf", "args": [200, 200, 10], "starts": [6.27134675518763e-181, 6.895595205946847e-13]},
    {"fn": "nct_cdf", "args": [-20, 5, 30], "starts": [2.2020717254295503e-209, 5.4511950509095186e-14]},
    {"fn": "nct_cdf", "args": [-3, 5, 30], "starts": [2.8742454990305315e-205, 0]},
    {"fn": "nct_cdf", "args": [1, 5, 30], "starts": [2.185031541784132e-161, 2.9874775064204654e-177]},
    {"fn": "nct_cdf", "args": [4, 5, 30], "starts": [1.4567178284843603e-44, 2.3417836859891128e-89]},
    {"fn": "nct_quantile", "args": [1e-12, 5, 30], "starts": [8.018426182147387, 8.053665272895145]},
    {"fn": "nct_quantile", "args": [1e-06, 5, 30], "starts": [10.99805090672251, 10.99805113595707]},
    {"fn": "ncchi2_quantile", "args": [1e-300, 2, 1000], "starts": [92.83915100260893, 2.807184435705627e-83]},
    {"fn": "ncchi2_isf", "args": [1e-300, 2, 1000], "starts": [3816.974739704324, 5542.425045121066]},
    {"fn": "ncchi2_isf", "args": [1e-100, 2, 1000], "starts": [2799.290457022322, 3498.434774494376]},
    {"fn": "ncchi2_isf", "args": [1e-30, 2, 1000], "starts": [1857.6352034211784, 2529.2263035600145]},
    {"fn": "ncchi2_isf", "args": [1e-12, 2, 1000], "starts": [1495.4877116183286, 1428.5490774963573]},
    {"fn": "ncchi2_isf", "args": [1e-06, 2, 1000], "starts": [1324.2997923028324, 1324.2997922796735]}
]
out = []
for c in CELLS:
    fn, args = c['fn'], c['args']
    fam, kind = fn.split('_')
    A, B = FUN[fam]
    pars = args[1:]
    if kind in ('cdf', 'sf'):
        side = 0 if kind == 'cdf' else 1
        a, b = A(args[0], *pars, side), B(args[0], *pars, side)
        gap = check(a, b, fn + str(args))
        val = a
    else:
        side = 0 if kind == 'quantile' else 1
        p = mpf(args[0])
        g = lambda u: log(A(exp(u), *pars, side)) - log(p)   # roots are positive in every cell here
        x0 = min((x for x in c['starts'] if x and x > 0), key=lambda x: abs(float(g(log(mpf(x))))))
        u = findroot(g, (log(mpf(x0)) - mpf('0.01'), log(mpf(x0)) + mpf('0.01')), solver='secant', tol=mpf(10) ** -50, maxsteps=200)
        val = exp(u)
        gap = check(B(val, *pars, side), p, fn + str(args) + ' method B at the root')
    out.append({'fn': fn, 'args': args, 'mp': nstr(val, 25), 'gap': nstr(gap, 3)})
    print(fn, args, out[-1]['mp'], 'A-B gap', out[-1]['gap'], flush=True)
json.dump({'mpmath': mp.dps, 'methods': 'A and B as in make_referee_3.py, agreeing to 1e-25', 'values': out},
          open(os.path.join(here, 'referee_3.json'), 'w'), indent=0)
