# Synthetic two-group survival data and statsmodels reference numbers for results/survival.mjs (test/survival.test.mjs),
# replacing R's aml (unlicensed; tally/engine/DATA-AUDIT.md row 1). MIT, Copyright (c) 2026 Daniel Brady.
# Data: numpy default_rng(SEED); group 0 (11 units) exponential mean 40, group 1 (13 units) mean 18, times rounded up to whole
# days (ties), each unit censored at a uniform(10, 120) time, rounded up. The seed is the first from 20261119 whose data keep
# the shape the test needs (group 0 median upper limit not reached, P between 0.04 and 0.1, hazard-ratio interval across 1,
# no survival plateau at exactly 0.5 so R's median is unambiguous, Efron and Breslow HR and profile and Wald lower limits apart by
# more than 0.02).
# Run from this folder:  python3 -I make_refs_survival.py > refs-survival.json ; then Rscript make_refs_survival.R
import json, numpy as np, scipy, statsmodels
from scipy import stats, optimize
from statsmodels.duration.hazard_regression import PHReg
SEED = 20261142
g = np.random.default_rng(SEED)
data = {"time": [], "event": [], "group": []}
for grp, n, rate in ((0, 11, 1 / 40), (1, 13, 1 / 18)):
    t = np.ceil(g.exponential(1 / rate, n)); c = np.ceil(g.uniform(10, 120, n))
    for ti, ci in zip(t, c):
        data["time"].append(int(min(ti, ci))); data["event"].append(int(ti <= ci)); data["group"].append(grp)
T, E, X = (np.array(data[k], float) for k in ("time", "event", "group"))
def fit(ties):
    m = PHReg(T, X[:, None], status=E, ties=ties); return m, m.fit()
m, f = fit("efron"); b, se = f.params[0], f.bse[0]; ll = m.loglike(f.params); q = stats.chi2.ppf(0.95, 1)
dev = lambda x: 2 * (ll - m.loglike(np.array([x]))) - q
prof = [optimize.brentq(dev, b - 20 * se, b, xtol=1e-14), optimize.brentq(dev, b, b + 20 * se, xtol=1e-14)]
mb, fb = fit("breslow")
out = {"seed": SEED, "versions": {"numpy": np.__version__, "scipy": scipy.__version__, "statsmodels": statsmodels.__version__}, "data": data,
       "statsmodels": {"HR": float(np.exp(b)), "profileLo": float(np.exp(prof[0])), "profileHi": float(np.exp(prof[1])),
                       "waldLo": float(np.exp(b - stats.norm.ppf(0.975) * se)), "breslowHR": float(np.exp(fb.params[0]))}}
print(json.dumps(out, indent=1))
