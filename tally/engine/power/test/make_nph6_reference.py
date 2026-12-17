# Power-6 references, independent of power.mjs. MIT, Copyright (c) 2026 Daniel Brady.
# (1) Continuous limits by scipy quad for the cases of r_check4.json: Fleming-Harrington weighted log-rank (pooled survival
#     r0 S0 + r1 S1) and max-combo (scipy multivariate normal for the critical value and the power).
# (2) Lakatos at small event counts: a seeded numpy simulation of the log-rank test (40,000 trials per case).
# Run: python3 test/make_nph6_reference.py > test/nph6_reference.json   (about 5 minutes; numpy 2, scipy 1.16)
import json, sys
import numpy as np
from scipy.integrate import quad
from scipy.optimize import brentq
from scipy.stats import norm, multivariate_normal

def H(h, cuts, t):
    a = 0.0; s = 0.0
    for i, hh in enumerate(h):
        b = cuts[i] if i < len(cuts) else np.inf
        if t <= a: break
        s += hh * (min(t, b) - a); a = b
    return s

def limits(c, W, alpha=0.05):
    cuts = c["cuts"]; h0 = c["controlHazards"]; h1 = [a * b for a, b in zip(h0, c["hazardRatios"])]
    A, T, eta, n = c["accrual"], c["duration"], c["dropoutHazard"], c["n"]
    r1 = c["ratio"] / (1 + c["ratio"]); r0 = 1 - r1
    haz = lambda h, t: h[sum(t >= x for x in cuts)]
    C = lambda t: 1.0 if A == 0 else min(1, max(0, (T - t) / A))
    Y = lambda h, r, t: r * np.exp(-H(h, cuts, t) - eta * t) * C(t)
    Sp = lambda t: r0 * np.exp(-H(h0, cuts, t)) + r1 * np.exp(-H(h1, cuts, t))
    w = lambda k, t: Sp(t) ** W[k][0] * (1 - Sp(t)) ** W[k][1]
    pts = sorted(set([x for x in cuts if x < T] + ([T - A] if A > 0 else [])))
    q = lambda f: quad(f, 0, T, points=pts or None, epsabs=1e-14, epsrel=1e-12, limit=1000)[0]
    y = lambda t: (Y(h1, r1, t), Y(h0, r0, t))
    num = [q(lambda t, k=k: w(k, t) * y(t)[0] * y(t)[1] / sum(y(t)) * (haz(h1, t) - haz(h0, t))) for k in range(len(W))]
    v = lambda t: (y(t)[0] * haz(h1, t) + y(t)[1] * haz(h0, t)) * y(t)[0] * y(t)[1] / sum(y(t)) ** 2
    K = len(W); cov = np.array([[q(lambda t, a=a, b=b: w(a, t) * w(b, t) * v(t)) for b in range(K)] for a in range(K)])
    e = -np.array(num) / np.sqrt(np.diag(cov)) * np.sqrt(n)
    zc = norm.ppf(1 - alpha / 2)
    fh = [float(norm.cdf(x - zc) + norm.cdf(-x - zc)) for x in e]
    R = cov / np.sqrt(np.outer(np.diag(cov), np.diag(cov))); R = R * (1 - 1e-9) + np.eye(K) * 1e-9
    mvn = multivariate_normal(mean=np.zeros(K), cov=R, allow_singular=True, seed=1)
    inside = lambda lo, hi: mvn.cdf(hi, lower_limit=lo)
    mvn.maxpts = 2_000_000 * K; mvn.abseps = 1e-7; mvn.releps = 0
    crit = brentq(lambda x: inside(-x * np.ones(K), x * np.ones(K)) - (1 - alpha), zc, 4, xtol=1e-9)
    mc = 1 - inside(-crit - e, crit - e)
    return fh, float(crit), float(mc)

def inv(h, cuts, E):
    out = np.empty_like(E); a = 0.0; rem = E.copy(); done = np.zeros(E.shape, bool)
    for i, hh in enumerate(h):
        b = cuts[i] if i < len(cuts) else np.inf; step = hh * (b - a)
        here = (~done) & (rem <= step); out[here] = a + rem[here] / hh; done |= here; rem = np.where(done, rem, rem - step); a = b
    return out

def logrank_z(t, d, g):
    o = np.lexsort((-d, t)); t, d, g = t[o], d[o], g[o]
    ut, first = np.unique(t, return_index=True)
    Y = len(t) - first; Y1 = (g[::-1].cumsum()[::-1])[first]
    D = np.add.reduceat(d, first); D1 = np.add.reduceat(d * g, first); m = D > 0
    U = np.sum(D1[m] - D[m] * Y1[m] / Y[m])
    V = np.sum(np.where(Y[m] > 1, D[m] * (Y1[m] / Y[m]) * (1 - Y1[m] / Y[m]) * (Y[m] - D[m]) / np.maximum(Y[m] - 1, 1), 0))
    return -U / np.sqrt(V) if V > 0 else 0.0

def sim_power(c, reps, rng, alpha=0.05):
    cuts = c["cuts"]; h0 = c["controlHazards"]; h1 = [a * b for a, b in zip(h0, c["hazardRatios"])]
    A, T, eta, n = c["accrual"], c["duration"], c["dropoutHazard"], int(c["n"])
    n1 = int(round(n * c["ratio"] / (1 + c["ratio"]))); g = np.r_[np.ones(n1, int), np.zeros(n - n1, int)]
    zc = norm.ppf(1 - alpha / 2); hits = 0; ev = 0
    for _ in range(reps):
        entry = A * rng.random(n); E = rng.exponential(1.0, n)
        x = np.where(g == 1, inv(h1, cuts, E), inv(h0, cuts, E))
        loss = rng.exponential(1 / eta, n) if eta > 0 else np.full(n, np.inf)
        cens = np.minimum(loss, T - entry); t = np.minimum(x, cens); d = (x <= cens).astype(int)
        hits += abs(logrank_z(t, d, g)) > zc; ev += d.sum()
    p = hits / reps
    return p, float(np.sqrt(p * (1 - p) / reps)), ev / reps

W4 = [[0, 0], [0, 1], [1, 0], [1, 1]]
out = {"seed": 20261119, "weights": W4, "limits": [], "small": []}
for c in [c for c in json.load(open("test/r_check4.json")) if c["kind"] == "nph"]:
    fh, crit, mc = limits(c, W4)
    out["limits"].append({"id": c["id"], "fh": fh, "maxcomboCritical": crit, "maxcomboPower": mc})
    print(c["id"], fh, crit, mc, file=sys.stderr)
small = [  # synthetic designs with about 15 to 60 events
 {"id": "s_ph20", "controlHazards": [0.1], "cuts": [], "hazardRatios": [0.4], "accrual": 6, "duration": 18, "dropoutHazard": 0, "n": 30, "ratio": 1},
 {"id": "s_ph40", "controlHazards": [0.1], "cuts": [], "hazardRatios": [0.5], "accrual": 6, "duration": 18, "dropoutHazard": 0, "n": 60, "ratio": 1},
 {"id": "s_delay", "controlHazards": [0.08, 0.08], "cuts": [3], "hazardRatios": [1, 0.4], "accrual": 6, "duration": 24, "dropoutHazard": 0.01, "n": 50, "ratio": 1},
 {"id": "s_ratio2", "controlHazards": [0.15], "cuts": [], "hazardRatios": [0.45], "accrual": 4, "duration": 12, "dropoutHazard": 0, "n": 45, "ratio": 2},
 {"id": "s_cross", "controlHazards": [0.1, 0.1], "cuts": [4], "hazardRatios": [1.4, 0.35], "accrual": 6, "duration": 24, "dropoutHazard": 0, "n": 80, "ratio": 1}]
rng = np.random.default_rng(20261119)
for c in small:
    p, se, ev = sim_power(c, 40000, rng)
    out["small"].append({**c, "simPower": p, "simSe": se, "simEvents": float(ev), "reps": 40000})
    print(c["id"], p, se, ev, file=sys.stderr)
json.dump(out, sys.stdout, indent=1)
