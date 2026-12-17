"""Reference values for tally_mvt.mjs by mpmath (development only; nothing here ships with Tally).
MIT License, Copyright (c) 2026 Daniel Brady.

Independent of the module: 34 digits; composite 20 point Gauss-Legendre (nodes from mpmath); the
range integral is over the largest value z (the module uses the smallest and Gauss-Kronrod); the
scale integral is over t = sqrt(s) (the module uses s). Every value is computed twice (panel widths
x 1 and x 0.8 with 24 nodes); panels are halved until the two agree to 1e-28.
Run: python3 test/make_mvt_reference.py   (about 15 minutes on 4 cores) -> test/mvt_reference.json
"""
import json, sys
from multiprocessing import Pool
import mpmath as mp

mp.mp.dps = 34
INF = float('inf')
RANGE = [  # q, k, df, nranges
    (3.5, 4, 20, 1), (3.876777, 3, 10, 1), (2, 2, 1, 1), (10, 2, 1, 1), (4.5, 5, 2, 1), (0.5, 3, 5, 1),
    (6, 10, 30, 1), (5, 20, 120, 1), (7, 50, 15, 1), (9, 100, 60, 1), (3, 3, 7.5, 1), (4, 6, 1000, 1),
    (3.3, 3, 100000, 1), (4, 4, INF, 1), (2.5, 10, INF, 1), (5, 3, 12, 2), (4.25, 4, INF, 3), (15, 3, 3, 1),
    (8, 5, 8, 1), (12, 4, 25, 1)]
DUNNETT = [  # c, lambdas (None: n0 = 8, n = 5, 6, 7), df, sides
    (2.5, None, 22, 2), (2.6165, [mp.sqrt(mp.mpf(1) / 2)] * 5, 41, 2), (2, [0.3, 0.5, 0.7, 0.9], 10, 1),
    (-0.5, [0.3, 0.5, 0.7, 0.9], 10, 1), (2.25, [0.5, 0.5, 0.5], INF, 2), (4.5, [0.625, -0.25], 5, 2)]



def gl(n):
    """Gauss-Legendre nodes and weights on [-1, 1] by Newton's method on the Legendre polynomial."""
    out = []
    for i in range(1, n + 1):
        x = mp.cos(mp.pi * (i - mp.mpf(1) / 4) / (n + mp.mpf(1) / 2))
        for _ in range(100):
            p0, p1 = mp.mpf(1), x
            for j in range(2, n + 1):
                p0, p1 = p1, ((2 * j - 1) * x * p1 - (j - 1) * p0) / j
            d = n * (x * p1 - p0) / (x * x - 1)
            dx = p1 / d
            x -= dx
            if abs(dx) < mp.mpf(10) ** (-32):
                break
        out.append((x, 2 / ((1 - x * x) * d * d)))
    return out


def composite(f, a, b, width, nodes):
    n = max(1, int(mp.ceil((b - a) / width)))
    h = (b - a) / n
    total = mp.mpf(0)
    for i in range(n):
        c = a + h * (i + mp.mpf(1) / 2)
        total += sum(w * f(c + h / 2 * x) for x, w in nodes) * h / 2
    return total


def over_scale(G, scale, df, fac, nodes):
    if df == INF:
        return G(mp.mpf(scale))
    nu = mp.mpf(df)
    m = mp.sqrt((nu - 1) / nu)
    half = mp.sqrt(190 / nu)
    lo, hi = mp.sqrt(max(mp.mpf(0), m - half)), mp.sqrt(m + half)
    lc = mp.log(2) + nu / 2 * mp.log(nu / 2) - mp.loggamma(nu / 2)
    f = lambda t: 2 * t * mp.exp(lc + (nu - 1) * mp.log(t * t) - nu * t ** 4 / 2) * G(scale * t * t)
    width = fac * min(mp.mpf('0.2'), mp.mpf('1.5') / mp.sqrt(nu), 2 / abs(mp.mpf(scale)))
    return composite(f, lo, hi, width, nodes)


def range_cdf(q, k, df, r, fac, nodes):
    def W(w):
        f = lambda z: mp.npdf(z) * (mp.ncdf(z) - mp.ncdf(z - w)) ** (k - 1)
        return (k * composite(f, mp.mpf(-12.5), mp.mpf(12.5) + w, fac / mp.sqrt(1 + 2 * mp.log(k)), nodes)) ** r
    return over_scale(W, mp.mpf(q), df, fac, nodes)


def dunnett_cdf(c, lam, df, sides, fac, nodes):
    rr = [mp.sqrt(1 - l * l) for l in lam]
    def H(a):
        def f(z):
            p = mp.npdf(z)
            for l, r_ in zip(lam, rr):
                p *= mp.ncdf((a - l * z) / r_) - (mp.ncdf((-a - l * z) / r_) if sides == 2 else 0)
            return p
        return composite(f, mp.mpf(-12.5), mp.mpf(12.5), fac * min(1, 2 * min(r_ / abs(l) for l, r_ in zip(lam, rr) if l != 0)), nodes)
    return over_scale(H, mp.mpf(c), df, fac, nodes)


def one(job):
    """One case: two runs (20 nodes; 24 nodes on panels 0.8 as wide); panels are halved until they agree to 1e-28."""
    kind, args = job
    n20, n24 = gl(20), gl(24)
    for fac in (mp.mpf(1), mp.mpf('0.5'), mp.mpf('0.25')):
        if kind == 'range':
            q, k, df, r = args
            a, b = range_cdf(q, k, df, r, fac, n20), range_cdf(q, k, df, r, fac * mp.mpf('0.8'), n24)
            rec = {'kind': kind, 'q': q, 'k': k, 'df': 'Infinity' if df == INF else df, 'nranges': r}
        else:
            c, lam, df, sides = args
            lam = [mp.sqrt(mp.mpf(n) / (8 + n)) for n in (5, 6, 7)] if lam is None else [mp.mpf(l) for l in lam]
            a, b = dunnett_cdf(c, lam, df, sides, fac, n20), dunnett_cdf(c, lam, df, sides, fac * mp.mpf('0.8'), n24)
            rec = {'kind': kind, 'c': c, 'lambdas': [float(l) for l in lam], 'df': 'Infinity' if df == INF else df, 'sides': sides}
        if abs(a - b) <= mp.mpf(10) ** (-28):
            break
    else:
        raise RuntimeError(f'two resolutions differ: {job} {mp.nstr(a - b, 5)}')
    rec.update(cdf=mp.nstr(b, 32), sf=mp.nstr(1 - b, 32), twoRuns=mp.nstr(abs(a - b), 3))
    print(rec, file=sys.stderr, flush=True)
    return rec


if __name__ == '__main__':
    jobs = [('range', a) for a in RANGE] + [('dunnett', a) for a in DUNNETT]
    with Pool(4) as pool:
        recs = pool.map(one, jobs, chunksize=1)
    out = {'made_by': 'make_mvt_reference.py', 'mpmath': mp.__version__, 'digits': 34, 'cases': recs}
    with open(__file__.replace('make_mvt_reference.py', 'mvt_reference.json'), 'w') as fh:
        json.dump(out, fh, indent=1)
