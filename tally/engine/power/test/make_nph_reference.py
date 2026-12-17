# Non-proportional hazards log-rank references, independent of power.mjs. MIT, Copyright (c) 2026 Daniel Brady.
# (1) the continuous limit of the Lakatos statistic by scipy quad (tolerance 1e-12) for the cases of r_check3.json;
# (2) a seeded numpy simulation of the log-rank test (20,000 trials per case) on synthetic data.
# Run: python3 test/make_nph_reference.py > test/nph_reference.json   (about 2 minutes)
import json, sys
import numpy as np
from scipy.integrate import quad
from scipy.stats import norm

def setup(c):
    cuts = c["cuts"]; h0 = c["controlHazards"]; h1 = [a * b for a, b in zip(h0, c["hazardRatios"])]
    return cuts, h0, h1

def H(h, cuts, t):
    a = 0.0; s = 0.0
    for i, hh in enumerate(h):
        b = cuts[i] if i < len(cuts) else np.inf
        if t <= a: break
        s += hh * (min(t, b) - a); a = b
    return s

def limit_power(c, alpha=0.05):
    cuts, h0, h1 = setup(c); A, T, eta, n = c["accrual"], c["duration"], c["dropoutHazard"], c["n"]
    r1 = c["ratio"] / (1 + c["ratio"]); r0 = 1 - r1
    haz = lambda h, t: h[sum(t >= x for x in cuts)]
    C = lambda t: 1.0 if A == 0 else min(1, max(0, (T - t) / A))
    Y = lambda h, r, t: r * np.exp(-H(h, cuts, t) - eta * t) * C(t)
    pts = sorted(set([x for x in cuts if x < T] + ([T - A] if A > 0 else [])))
    q = lambda f: quad(f, 0, T, points=pts or None, epsabs=1e-14, epsrel=1e-12, limit=1000)[0]
    num = q(lambda t: Y(h1, r1, t) * Y(h0, r0, t) / (Y(h1, r1, t) + Y(h0, r0, t)) * (haz(h1, t) - haz(h0, t)))
    var = q(lambda t: (Y(h1, r1, t) * haz(h1, t) + Y(h0, r0, t) * haz(h0, t)) * Y(h1, r1, t) * Y(h0, r0, t) / (Y(h1, r1, t) + Y(h0, r0, t)) ** 2)
    ev = q(lambda t: Y(h1, r1, t) * haz(h1, t) + Y(h0, r0, t) * haz(h0, t))
    e = -num / np.sqrt(var) * np.sqrt(n); zc = norm.ppf(1 - alpha / 2)
    return norm.cdf(e - zc) + norm.cdf(-e - zc), ev * n

def inv(h, cuts, E):
    out = np.empty_like(E); a = 0.0; rem = E.copy(); done = np.zeros(E.shape, bool)
    for i, hh in enumerate(h):
        b = cuts[i] if i < len(cuts) else np.inf; step = hh * (b - a)
        here = (~done) & (rem <= step); out[here] = a + rem[here] / hh; done |= here; rem = np.where(done, rem, rem - step); a = b
    return out

def logrank_z(t, d, g):
    o = np.lexsort((-d, t)); t, d, g = t[o], d[o], g[o]
    ut, first = np.unique(t, return_index=True); last = np.append(first[1:], len(t))
    Y = len(t) - first; Y1 = np.array([g[f:].sum() for f in first]) if False else (g[::-1].cumsum()[::-1])[first]
    D = np.add.reduceat(d, first); D1 = np.add.reduceat(d * g, first)
    m = D > 0
    U = np.sum(D1[m] - D[m] * Y1[m] / Y[m])
    V = np.sum(np.where(Y[m] > 1, D[m] * (Y1[m] / Y[m]) * (1 - Y1[m] / Y[m]) * (Y[m] - D[m]) / np.maximum(Y[m] - 1, 1), 0))
    return -U / np.sqrt(V)

def sim_power(c, reps, rng, alpha=0.05):
    cuts, h0, h1 = setup(c); A, T, eta, n = c["accrual"], c["duration"], c["dropoutHazard"], int(c["n"])
    n1 = int(round(n * c["ratio"] / (1 + c["ratio"]))); g = np.r_[np.ones(n1, int), np.zeros(n - n1, int)]
    zc = norm.ppf(1 - alpha / 2); hits = 0
    for _ in range(reps):
        entry = A * rng.random(n); E = rng.exponential(1.0, n)
        x = np.where(g == 1, inv(h1, cuts, E), inv(h0, cuts, E))
        loss = rng.exponential(1 / eta, n) if eta > 0 else np.full(n, np.inf)
        cens = np.minimum(loss, T - entry); t = np.minimum(x, cens); d = (x <= cens).astype(int)
        hits += abs(logrank_z(t, d, g)) > zc
    p = hits / reps
    return p, float(np.sqrt(p * (1 - p) / reps))

cases = [c for c in json.load(open(sys.argv[1] if len(sys.argv) > 1 else "test/r_check3.json")) if c["kind"] == "nph"]
rng = np.random.default_rng(20261119); out = []
for c in cases:
    lp, ev = limit_power(c); sp, se = sim_power(c, 20000, rng)
    out.append({"id": c["id"], "limitPower": lp, "limitEvents": ev, "simPower": sp, "simSe": se, "reps": 20000})
    print(c["id"], lp, sp, se, file=sys.stderr)
json.dump({"seed": 20261119, "cases": out}, sys.stdout, indent=1)
