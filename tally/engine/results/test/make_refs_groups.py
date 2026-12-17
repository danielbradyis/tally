# Reference numbers for results/groups.mjs, from SciPy and statsmodels (BSD), written independently of the module.
# Run: python3 -I make_refs_groups.py > refs-groups.json   (SciPy 1.18.1, statsmodels 0.15.0; R is not installed here)
# The data are invented for the tests (a fixed seed, then stored in the file), not measured.
import json, math
import numpy as np
from scipy import stats, optimize
import statsmodels.api as sm
from statsmodels.discrete.discrete_model import NegativeBinomial
from statsmodels.stats.multitest import multipletests

rng = np.random.default_rng(20261119)
out = {}

# ---- Kruskal-Wallis and Dunn, no ties (4 groups, unequal n): H, P, Dunn z and P, Holm, against a control, exact Mann-Whitney
g4 = [list(np.round(rng.gamma(4, 5, n) + s, 3)) for n, s in [(7, 0), (6, 6), (8, 9), (5, 20)]]
def dunn(groups, pairs):
    allv = np.concatenate(groups); N = len(allv); r = stats.rankdata(allv); o = 0; mr = []
    for g in groups: mr.append(r[o:o + len(g)].mean()); o += len(g)
    _, c = np.unique(allv, return_counts=True); tie = float((c**3 - c).sum())
    v = N * (N + 1) / 12 - tie / (12 * (N - 1)); res = []
    for i, j in pairs:
        z = (mr[j] - mr[i]) / math.sqrt(v * (1 / len(groups[i]) + 1 / len(groups[j]))); res.append({"i": i, "j": j, "z": z, "p": 2 * stats.norm.sf(abs(z)), "rankDiff": mr[j] - mr[i]})
    adj = multipletests([x["p"] for x in res], method="holm")[1]
    for x, a in zip(res, adj): x["holm"] = float(a)
    return res
H, p = stats.kruskal(*g4); N = sum(len(g) for g in g4)
allp = [(i, j) for i in range(4) for j in range(i + 1, 4)]; ctl = [(0, j) for j in range(1, 4)]
mw = []
for i, j in allp:
    u = stats.mannwhitneyu(g4[j], g4[i], method="exact"); mw.append({"i": i, "j": j, "U": float(u.statistic), "p": float(u.pvalue), "ps": float(u.statistic) / (len(g4[i]) * len(g4[j]))})
mwh = multipletests([x["p"] for x in mw], method="holm")[1]
for x, a in zip(mw, mwh): x["holm"] = float(a)
out["kruskal4"] = {"groups": g4, "H": float(H), "p": float(p), "epsilon2": float(H) / (N - 1), "dunnAll": dunn(g4, allp), "dunnControl": dunn(g4, ctl), "mw": mw}

# ---- splitsex: two sides, holders with both sexes; one holder per side with one sex only (left out)
rows = []
for si, side in enumerate(["control", "treated"]):
    for h in range(7):
        hv = rng.normal(0, 1.2)
        for sx, off in [("F", 1.5), ("M", 0.0)]:
            for _ in range(int(rng.integers(2, 5))):
                rows.append({"side": side, "holder": f"{side[0]}{h}", "sex": sx, "value": round(float(10 + 2 * si + off * (1 + 0.6 * si) + hv + rng.normal(0, 1)), 3)})
rows = [r for r in rows if not (r["holder"] in ("c6", "t6") and r["sex"] == "M")]
import collections
cell = collections.defaultdict(list)
for r in rows: cell[(r["side"], r["holder"], r["sex"])].append(r["value"])
av = {"control": [], "treated": []}; df_ = {"control": [], "treated": []}; left = 0
for side in av:
    for h in sorted({k[1] for k in cell if k[0] == side}):
        if (side, h, "F") in cell and (side, h, "M") in cell:
            f, m = np.mean(cell[(side, h, "F")]), np.mean(cell[(side, h, "M")]); av[side].append((f + m) / 2); df_[side].append(f - m)
        else: left += 1
def welch(a, b):
    r = stats.ttest_ind(b, a, equal_var=False); ci = r.confidence_interval(0.95)
    return {"diff": float(np.mean(b) - np.mean(a)), "t": float(r.statistic), "df": float(r.df), "p": float(r.pvalue), "ci": [float(ci.low), float(ci.high)]}
out["splitsex"] = {"rows": rows, "left": left, "holders": [len(av["control"]), len(av["treated"])], "main": welch(av["control"], av["treated"]), "interaction": welch(df_["control"], df_["treated"]),
                   "diffMeans": [float(np.mean(df_["control"])), float(np.mean(df_["treated"]))]}

# ---- nbreg: three sides, a covariate, exposure; statsmodels NegativeBinomial (joint MLE), LR, profile limits, quasi-Poisson
def nbcase(n_per, mu_side, alpha, seed, covariate=True):
    r = np.random.default_rng(seed); side = np.repeat(np.arange(len(mu_side)), n_per); expo = r.integers(2, 6, size=side.size).astype(float)
    cov = np.round(r.uniform(0, 1, size=side.size), 3); mu = np.array(mu_side)[side] * expo * np.exp(0.8 * cov * covariate)
    y = r.negative_binomial(1 / alpha, 1 / (1 + alpha * mu)) if alpha > 0 else r.poisson(mu)
    return side, expo, cov, y

def design(side, cov, K, use_cov=True):
    X = [np.ones(side.size)] + [(side == k).astype(float) for k in range(1, K)] + ([cov] if use_cov else [])
    return np.column_stack(X)

def nbfit(y, X, off, start=None):
    m = NegativeBinomial(y, X, offset=off, loglike_method="nb2")
    if start is None:
        p0 = sm.GLM(y, X, family=sm.families.Poisson(), offset=off).fit().params; start = np.append(p0, 0.5)
    r = m.fit(start_params=start, method="bfgs", maxiter=5000, disp=0, gtol=1e-10)
    return m.fit(start_params=r.params, method="newton", maxiter=500, disp=0, tol=1e-13)

from scipy.special import gammaln
def nb_ll(par, y, X, off):  # NB2 log-likelihood, par = betas then log alpha
    a = math.exp(min(max(par[-1], -14.0), 10.0)); mu = np.exp(np.clip(X @ par[:-1] + off, -50, 50)); t = 1 / a
    v = float(np.sum(gammaln(y + t) - gammaln(t) - gammaln(y + 1) + t * np.log(t / (t + mu)) + y * np.log(mu / (t + mu))))
    return v if math.isfinite(v) else -1e300
def nb_prof(y, X, off, start):
    f = lambda p: -nb_ll(p, y, X, off)
    r = optimize.minimize(f, start, method="BFGS", options={"gtol": 1e-10, "maxiter": 2000}); r = optimize.minimize(f, r.x, method="Nelder-Mead", options={"xatol": 1e-11, "fatol": 1e-13, "maxiter": 20000})
    r = optimize.minimize(f, r.x, method="BFGS", options={"gtol": 1e-11, "maxiter": 2000}); return -r.fun

def nbcase_out(side, expo, cov, y, K, use_cov=True):
    X = design(side, cov, K, use_cov); off = np.log(expo); r = nbfit(y, X, off); a = float(r.params[-1]); llf = float(r.llf)
    X0 = design(side, cov, 1, use_cov)[:, :1 + (1 if use_cov else 0)] if True else None
    X0 = np.column_stack([np.ones(side.size)] + ([cov] if use_cov else [])); r0 = nbfit(y, X0, off)
    lr = 2 * (llf - float(r0.llf)); lrp = float(stats.chi2.sf(lr, K - 1))
    prof = []
    for k in range(1, K):
        b = float(r.params[k]); crit = stats.chi2.ppf(0.95, 1)
        def pl(bk):
            keep = [c for c in range(X.shape[1]) if c != k]; return 2 * (llf - nb_prof(y, X[:, keep], off + bk * X[:, k], np.append(r.params[keep], math.log(a)))) - crit
        lo = optimize.brentq(pl, b - 3, b, xtol=1e-12, rtol=1e-13); hi = optimize.brentq(pl, b, b + 3, xtol=1e-12, rtol=1e-13)
        prof.append({"b": b, "seCond": None, "ci": [math.exp(lo), math.exp(hi)], "rr": math.exp(b)})
    # conditional SEs: GLM NB at the estimated alpha
    g = sm.GLM(y, X, family=sm.families.NegativeBinomial(alpha=a), offset=off).fit(tol=1e-13, maxiter=200)
    for k in range(1, K): prof[k - 1]["seCond"] = float(g.bse[k]); prof[k - 1]["seJoint"] = float(r.bse[k])
    # Poisson Pearson ratio (information) and quasi-Poisson
    gp = sm.GLM(y, X, family=sm.families.Poisson(), offset=off).fit(tol=1e-13)
    pearson = float(gp.pearson_chi2 / gp.df_resid)
    q = sm.GLM(y, X, family=sm.families.Poisson(), offset=off).fit(scale="X2", tol=1e-13); phi = float(q.scale); dfr = int(q.df_resid)
    q0 = sm.GLM(y, X0, family=sm.families.Poisson(), offset=off).fit(tol=1e-13)
    qprof = []
    for k in range(1, K):
        b = float(q.params[k]); crit = stats.t.ppf(0.975, dfr) ** 2; dev = float(sm.GLM(y, X, family=sm.families.Poisson(), offset=off).fit(tol=1e-13).deviance)
        def pl(bk):
            keep = [c for c in range(X.shape[1]) if c != k]; rr = sm.GLM(y, X[:, keep], family=sm.families.Poisson(), offset=off + bk * X[:, k]).fit(tol=1e-13); return (float(rr.deviance) - dev) / phi - crit
        lo = optimize.brentq(pl, b - 6, b, xtol=1e-12, rtol=1e-13); hi = optimize.brentq(pl, b, b + 6, xtol=1e-12, rtol=1e-13)
        qprof.append({"rr": math.exp(b), "ci": [math.exp(lo), math.exp(hi)]})
    F = ((float(q0.deviance) - float(q.deviance)) / (K - 1)) / phi
    return {"side": side.tolist(), "exposure": expo.tolist(), "cover": cov.tolist(), "y": [int(v) for v in y], "alpha": a, "theta": 1 / a, "llf": llf, "lr": lr, "lrp": lrp,
            "ratios": prof, "pearsonPoisson": pearson, "qp": {"phi": phi, "df": dfr, "F": F, "p": float(stats.f.sf(F, K - 1, dfr)), "ratios": qprof}}
s, e, c, y = nbcase(9, [0.5, 1.1, 2.0], 0.35, 11); out["nb3"] = nbcase_out(s, e, c, y, 3)
s, e, c, y = nbcase(12, [1.0, 1.9], 0.5, 12); out["nb2"] = nbcase_out(s, e, c, y, 2)
print(json.dumps(out))
