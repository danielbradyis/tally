# Second route for the shared gamma frailty (frailty.mjs): own NumPy code written separately, by a
# different algorithm. The EM of Klein (1992) on the full likelihood: E-step z_g = (nu + d_g) /
# (nu + A_g); M-step Cox with offset log z_g (Breslow ties) and the Breslow baseline; the marginal
# log-likelihood profiled over the baseline hazard (Nielsen et al. 1992), computed directly from the
# gamma integral, with the constant sum d_j log d_j - D removed so that theta = 0 gives the Cox log
# partial likelihood. theta by golden-section search on log theta. Not an independent tool: it checks
# the algebra (penalised fit + integrated-likelihood formula against EM + direct integral).
# Run from tally/engine/survival:  python3 test/make-frailty-checks.py   (needs NumPy only; reads
# the kidney-shaped data from test/frailty-r.json)
import json, math, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))

def breslow(beta, X, off, t, e):
    """Breslow log partial likelihood, score, information with offset; and the baseline jumps."""
    eta = X @ beta + off; r = np.exp(eta)
    ll, U, I = 0.0, np.zeros(X.shape[1]), np.zeros((X.shape[1],) * 2)
    jumps = {}
    for s in np.unique(t[e == 1]):
        risk = t >= s; dead = (t == s) & (e == 1); d = dead.sum()
        S0 = r[risk].sum(); S1 = (r[risk, None] * X[risk]).sum(0); S2 = (X[risk].T * r[risk]) @ X[risk]
        ll += eta[dead].sum() - d * math.log(S0)
        U += X[dead].sum(0) - d * S1 / S0
        I += d * (S2 / S0 - np.outer(S1, S1) / S0 ** 2)
        jumps[s] = d / S0
    return ll, U, I, jumps

def marginal(theta, X, t, e, cl, beta0):
    G = cl.max() + 1; d = np.bincount(cl, weights=e, minlength=G); nu = 1 / theta
    z = np.ones(G); beta = beta0.copy()
    for it in range(20000):
        off = np.log(z)[cl]
        for _ in range(50):
            _, U, I, _ = breslow(beta, X, off, t, e); step = np.linalg.solve(I, U); beta = beta + step
            if np.abs(step).max() < 1e-13: break
        _, _, _, jumps = breslow(beta, X, off, t, e)
        times = np.array(sorted(jumps)); cum = np.cumsum([jumps[s] for s in times])
        Lam = np.array([cum[np.searchsorted(times, ti, 'right') - 1] if ti >= times[0] else 0.0 for ti in t])
        A = np.bincount(cl, weights=Lam * np.exp(X @ beta), minlength=G)
        znew = (nu + d) / (nu + A)
        if np.abs(znew - z).max() < 1e-13: z = znew; break
        z = znew
    off = np.log(z)[cl]
    _, _, _, jumps = breslow(beta, X, off, t, e)
    times = np.array(sorted(jumps)); cum = np.cumsum([jumps[s] for s in times])
    Lam = np.array([cum[np.searchsorted(times, ti, 'right') - 1] if ti >= times[0] else 0.0 for ti in t])
    A = np.bincount(cl, weights=Lam * np.exp(X @ beta), minlength=G)
    dj = np.array([((t == s) & (e == 1)).sum() for s in times])
    lam = np.array([jumps[s] for s in times])
    ll = (dj * np.log(lam)).sum() + (e * (X @ beta)).sum()
    ll += sum(nu * math.log(nu) - math.lgamma(nu) + math.lgamma(nu + d[g]) - (nu + d[g]) * math.log(nu + A[g]) for g in range(G))
    ll -= (dj * np.log(dj)).sum() - dj.sum()
    return ll, beta

def fit(X, t, e, cl):
    beta = np.zeros(X.shape[1])
    for _ in range(100):
        ll0, U, I, _ = breslow(beta, X, np.zeros(len(t)), t, e); step = np.linalg.solve(I, U); beta = beta + step
        if np.abs(step).max() < 1e-13: break
    ll0 = breslow(beta, X, np.zeros(len(t)), t, e)[0]
    f = lambda s: marginal(math.exp(s), X, t, e, cl, beta)[0]
    a, c = math.log(1e-3), math.log(50.0); g = (math.sqrt(5) - 1) / 2
    x1, x2 = c - g * (c - a), a + g * (c - a); f1, f2 = f(x1), f(x2)
    while c - a > 1e-7:
        if f1 >= f2: c, x2, f2 = x2, x1, f1; x1 = c - g * (c - a); f1 = f(x1)
        else: a, x1, f1 = x1, x2, f2; x2 = a + g * (c - a); f2 = f(x2)
    s = (a + c) / 2; ll, b = marginal(math.exp(s), X, t, e, cl, beta)
    return {"theta": math.exp(s), "coefficients": list(b), "logLikIntegrated": ll, "logLikCox": ll0}

# Simulated clustered data (fixed seed, stored with the result): 30 clusters of 6, simulated theta 1 (fitted 0.62),
# Weibull baseline, two covariates, about 25% censored. Integer times give ties.
rng = np.random.default_rng(20261119)
G, m = 30, 6
cl = np.repeat(np.arange(G), m); zf = rng.gamma(1.0, 1.0, G)[cl]
X = np.column_stack([rng.integers(0, 2, G * m), rng.normal(0, 1, G * m).round(2)])
T = np.ceil(10 * (rng.exponential(1, G * m) / (zf * np.exp(X @ np.array([0.7, -0.5])))) ** 0.8)
C = np.ceil(rng.uniform(5, 40, G * m))
t = np.minimum(T, C); e = (T <= C).astype(float)
sim = {"time": t.tolist(), "event": e.astype(int).tolist(), "cluster": cl.tolist(), "trt": X[:, 0].astype(int).tolist(), "z": X[:, 1].tolist()}
out = {"sim": {"data": sim, "breslow": fit(X, t, e, cl)}}

# kidney-shaped simulated set (38 clusters of 2, made and stored by test/frailty-r.R from a fixed seed;
# it replaces R survival's kidney table, which has no licence on the allowed list, AGENTS.md rule 3)
k = json.load(open(os.path.join(HERE, 'frailty-r.json')))["kidlike"]["data"]
Xk = np.column_stack([k["age"], k["sexmale"]]); ids = sorted(set(k["cluster"]))
out["kidlike"] = {"breslow": fit(Xk, np.array(k["time"], float), np.array(k["event"], float), np.array([ids.index(i) for i in k["cluster"]]))}
json.dump(out, open(os.path.join(HERE, 'frailty-checks.json'), 'w'), indent=1)
print(json.dumps({k: v.get("breslow") for k, v in out.items()}, indent=1))
