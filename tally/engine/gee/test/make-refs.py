# Reference values for the GEE tests. Run from tally/engine/gee: python3 test/make-refs.py
# Two independent sources, numbers only:
#   (1) statsmodels GEE (BSD): coefficients, scale, working correlation (exchangeable, unstructured),
#       naive, robust (Liang-Zeger) and bias-reduced (Mancl-DeRouen) covariances; AR(1) with alpha held fixed.
#   (2) a plain NumPy/SciPy GEE written here from the papers in the unwhitened form (V = phi A R A,
#       H_ii = D (sum D'V^-1 D)^-1 D' V^-1, not symmetric; scipy.linalg.sqrtm for Kauermann-Carroll):
#       the Kauermann-Carroll covariance (statsmodels has none) and the AR(1) lag-1 moment estimate
#       (statsmodels' AR(1) estimator is a different one). Its LZ and MD are compared with statsmodels below.
import json, os, warnings
import numpy as np, scipy, scipy.linalg as sl
import statsmodels, statsmodels.api as sm
from statsmodels.genmod import cov_struct as cs

warnings.simplefilter("ignore")
rng = np.random.default_rng(20261119)


def make(G, sizes, family, rho, balanced_T=None, theta=None):
    rows = []
    for g in range(G):
        m = balanced_T or int(rng.integers(sizes[0], sizes[1] + 1))
        arm = g % 2
        u = rng.normal()
        z = np.sqrt(rho) * u + np.sqrt(1 - rho) * rng.normal(size=m)
        if balanced_T:  # serial dependence too
            for t in range(1, m):
                z[t] = 0.5 * z[t - 1] + np.sqrt(0.75) * z[t]
        for t in range(m):
            x = float(np.round(rng.normal(), 3))
            eff = float(np.round(rng.uniform(0.5, 2.0), 3))
            lin = 0.3 + 0.6 * arm - 0.4 * x + 0.1 * t
            if family == "gaussian":
                yv = float(np.round(2 + lin + z[t], 4))
            elif family == "binomial":
                yv = float(lin + 1.3 * z[t] - 0.6 > 0)
            else:
                lam = eff * np.exp(0.5 + 0.5 * lin + 0.35 * z[t])
                yv = float(rng.poisson(lam * (rng.gamma(theta, 1 / theta) if theta else 1)))
            rows.append((g + 1, t, arm, x, eff, yv))
    a = np.array(rows)
    return dict(id=a[:, 0].astype(int), time=a[:, 1].astype(int), arm=a[:, 2], x=a[:, 3], logEffort=np.log(a[:, 4]), y=a[:, 5])


FAM = {"gaussian": lambda th: sm.families.Gaussian(), "binomial": lambda th: sm.families.Binomial(),
       "poisson": lambda th: sm.families.Poisson(), "negativeBinomial": lambda th: sm.families.NegativeBinomial(alpha=1 / th)}
VAR = {"gaussian": lambda m, th: np.ones_like(m), "binomial": lambda m, th: m * (1 - m),
       "poisson": lambda m, th: m, "negativeBinomial": lambda m, th: m + m * m / th}


def numpy_gee(d, X, family, corr, theta, alpha_fixed=None, offset=None):
    N, p = X.shape
    groups = [np.where(d["id"] == g)[0] for g in dict.fromkeys(d["id"].tolist())]
    off = np.zeros(N) if offset is None else offset
    inv = (lambda e: e) if family == "gaussian" else (lambda e: 1 / (1 + np.exp(-e))) if family == "binomial" else np.exp
    dmu = (lambda e: np.ones_like(e)) if family == "gaussian" else (lambda e: inv(e) * (1 - inv(e))) if family == "binomial" else np.exp
    beta, alpha = np.zeros(p), 0.0
    if family != "gaussian":
        beta = np.linalg.lstsq(X, np.log(d["y"] + 0.5) - off if family != "binomial" else np.log((d["y"] + 0.5) / (1.5 - d["y"])), rcond=None)[0]

    def R(ix):
        t = d["time"][ix]
        if corr == "independence": return np.eye(len(ix))
        if corr == "exchangeable": return np.full((len(ix), len(ix)), alpha) + (1 - alpha) * np.eye(len(ix))
        return alpha ** np.abs(t[:, None] - t[None, :])

    for it in range(500):
        eta = X @ beta + off; mu = inv(eta); sd = np.sqrt(VAR[family](mu, theta)); e = (d["y"] - mu) / sd
        phi = np.sum(e ** 2) / (N - p)
        if alpha_fixed is not None: alpha = alpha_fixed
        elif corr == "exchangeable":
            s = sum((np.sum(e[ix]) ** 2 - np.sum(e[ix] ** 2)) / 2 for ix in groups); k = sum(len(ix) * (len(ix) - 1) / 2 for ix in groups)
            alpha = s / ((k - p) * phi)
        elif corr == "ar1":
            s = k = 0
            for ix in groups:
                ix = ix[np.argsort(d["time"][ix])]; adj = np.diff(d["time"][ix]) == 1
                s += np.sum((e[ix][1:] * e[ix][:-1])[adj]); k += adj.sum()
            alpha = s / ((k - p) * phi)
        H = np.zeros((p, p)); U = np.zeros(p); parts = []
        for ix in groups:
            D = dmu(eta[ix])[:, None] * X[ix]; V = phi * np.outer(sd[ix], sd[ix]) * R(ix); Vi = np.linalg.inv(V)
            H += D.T @ Vi @ D; U += D.T @ Vi @ (d["y"][ix] - mu[ix]); parts.append((D, Vi, d["y"][ix] - mu[ix]))
        step = np.linalg.solve(H, U)
        if np.max(np.abs(step)) < 1e-13: break
        beta = beta + step
    Hi = np.linalg.inv(H); M = {k: np.zeros((p, p)) for k in ("LZ", "MD", "KC")}
    for D, Vi, r in parts:
        Hii = D @ Hi @ D.T @ Vi; I = np.eye(len(r))
        for k, adj in (("LZ", I), ("MD", np.linalg.inv(I - Hii)), ("KC", np.real(sl.sqrtm(np.linalg.inv(I - Hii))))):
            u = D.T @ Vi @ adj @ r; M[k] += np.outer(u, u)
    return dict(beta=beta, alpha=float(alpha), phi=float(phi), **{k: Hi @ M[k] @ Hi for k in M}, naive=Hi)


cases = []


def case(cid, family, corr, G, sizes=(2, 6), rho=0.4, T=None, theta=None, offset=False, alpha_fixed=None, drop=0, terms=("arm", "x")):
    d = make(G, sizes, family, rho, balanced_T=T, theta=theta if family == "negativeBinomial" else None)
    if drop:  # unbalanced positions for the unstructured case
        keep = np.ones(len(d["y"]), bool); keep[rng.choice(len(keep), drop, replace=False)] = False
        d = {k: v[keep] for k, v in d.items()}
    X = np.column_stack([np.ones(len(d["y"]))] + [d[t] for t in terms])
    off = d["logEffort"] if offset else None
    struct = {"independence": cs.Independence, "exchangeable": cs.Exchangeable, "unstructured": cs.Unstructured,
              "ar1": lambda: cs.Autoregressive(grid=True)}[corr]()
    expect, src = {}, []
    use_sm = corr != "ar1" or alpha_fixed is not None
    if use_sm:
        mod = sm.GEE(d["y"], X, groups=d["id"], time=d["time"], family=FAM[family](theta), cov_struct=struct, offset=off)
        kw = dict(maxiter=2000, ctol=1e-13, params_niter=1)
        if alpha_fixed is not None:
            struct.dep_params = alpha_fixed; kw["first_dep_update"] = 10 ** 9
        r = mod.fit(cov_type="bias_reduced", **kw)
        if alpha_fixed is not None: assert struct.dep_params == alpha_fixed
        expect = dict(coefficients=r.params.tolist(), dispersion=float(r.scale), covNaive=r.cov_naive.tolist(),
                      covLZ=r.cov_robust.tolist(), covMD=r.cov_robust_bc.tolist())
        if corr in ("exchangeable", "unstructured") : expect["alpha"] = np.asarray(struct.dep_params).tolist()
        src.append("statsmodels")
    if corr != "unstructured":
        g = numpy_gee(d, X, family, corr, theta, alpha_fixed=alpha_fixed, offset=off)
        if use_sm:  # the two sources must agree with each other where both exist
            assert np.allclose(g["beta"], r.params, rtol=1e-7, atol=1e-9), cid
            assert np.allclose(g["LZ"], r.cov_robust, rtol=1e-6), cid
            assert np.allclose(g["MD"], r.cov_robust_bc, rtol=1e-6), cid
            # statsmodels holds the scale at 1 for the binomial, Poisson and negative binomial families; the NumPy naive is phi-scaled
            assert np.allclose(g["naive"] / g["phi"] * r.scale, r.cov_naive, rtol=1e-6), cid
        else:
            expect = dict(coefficients=g["beta"].tolist(), dispersion=g["phi"], covNaive=g["naive"].tolist(),
                          covLZ=g["LZ"].tolist(), covMD=g["MD"].tolist(), alpha=g["alpha"])
        expect["covKC"] = g["KC"].tolist(); expect["pearsonDispersion"] = g["phi"]; src.append("numpy")
    # Inference by the stated rule, computed with SciPy: MD on t(G - p); LZ times sqrt(G/(G-1)) on t(G - 1);
    # joint Wald test of the arm and x rows as F = W/2 on (2, G - p).
    from scipy import stats
    b = np.array(expect["coefficients"]); p = len(b); Gn = len(set(d["id"].tolist()))
    seMD = np.sqrt(np.diag(np.array(expect["covMD"]))); seLZ = np.sqrt(np.diag(np.array(expect["covLZ"])) * Gn / (Gn - 1))
    expect["pMD"] = (2 * stats.t.sf(np.abs(b / seMD), Gn - p)).tolist()
    expect["lowerMD"] = (b - stats.t.ppf(0.975, Gn - p) * seMD).tolist()
    expect["upperMD"] = (b + stats.t.ppf(0.975, Gn - p) * seMD).tolist()
    expect["pLZscaled"] = (2 * stats.t.sf(np.abs(b / seLZ), Gn - 1)).tolist()
    Lm = np.eye(p)[1:3]; Wd = float((Lm @ b) @ np.linalg.solve(Lm @ np.array(expect["covMD"]) @ Lm.T, Lm @ b))
    expect["waldMD"] = dict(F=Wd / 2, df2=Gn - p, p=float(stats.f.sf(Wd / 2, 2, Gn - p)))
    expect["clusters"] = Gn
    model = dict(response="y", terms=[[t] for t in terms], family=family, correlation=corr, cluster="id", time="time")
    if theta and family == "negativeBinomial": model["theta"] = theta
    if offset: model["offset"] = "logEffort"
    if alpha_fixed is not None: model["alpha"] = alpha_fixed
    if use_sm and family in ("binomial", "poisson", "negativeBinomial"): model["dispersion"] = "fixed"
    cases.append(dict(id=cid, sources=src, model=model, data={k: v.tolist() for k, v in d.items()}, expect=expect))


case("gauss.indep", "gaussian", "independence", 12)
case("gauss.exch", "gaussian", "exchangeable", 14)
case("binom.indep", "binomial", "independence", 30, sizes=(3, 8))
case("binom.exch", "binomial", "exchangeable", 30, sizes=(3, 8))
case("pois.exch.offset", "poisson", "exchangeable", 16, offset=True)
case("nb.exch.offset", "negativeBinomial", "exchangeable", 18, theta=3.0, offset=True)
case("gauss.ar1.fixed", "gaussian", "ar1", 12, T=5, alpha_fixed=0.45, terms=("arm", "x", "time"))
case("pois.ar1.fixed", "poisson", "ar1", 15, T=4, alpha_fixed=0.3, offset=True)
case("gauss.ar1", "gaussian", "ar1", 12, T=5, terms=("arm", "x", "time"))
case("binom.ar1", "binomial", "ar1", 40, T=4)
case("pois.ar1.unequal", "poisson", "ar1", 20, sizes=(1, 6), offset=True)
case("gauss.unstr", "gaussian", "unstructured", 20, T=4, terms=("arm", "x", "time"))
case("pois.unstr.gaps", "poisson", "unstructured", 30, T=4, drop=12, offset=True)

out = dict(made_by="test/make-refs.py", versions=dict(statsmodels=statsmodels.__version__, numpy=np.__version__, scipy=scipy.__version__), cases=cases)
with open(os.path.join(os.path.dirname(__file__), "refs.json"), "w") as f:
    json.dump(out, f)
print(len(cases), "cases")
