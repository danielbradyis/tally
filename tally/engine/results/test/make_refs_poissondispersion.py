# Reference values for poissondispersion (job stats-g13-s1, 10 Dec 2026): statsmodels GLM Poisson, intercept only, offset log(time);
# pearson_chi2 and df_resid, P from scipy.stats.chi2.sf. Run with python -I in a fresh venv; versions are written into the output.
# Usage: python -I make_refs_poissondispersion.py data-poissondispersion.json refs-poissondispersion.json
import json, sys
import numpy as np, scipy, statsmodels
import statsmodels.api as sm
from scipy.stats import chi2
data = json.load(open(sys.argv[1]))
out = {"source": "statsmodels %s GLM(Poisson, offset log time), numpy %s, scipy %s, Python %s" % (statsmodels.__version__, np.__version__, scipy.__version__, sys.version.split()[0]), "cases": []}
for c in data["cases"]:
    y = np.array(c["events"], float); t = np.array(c["time"], float)
    r = sm.GLM(y, np.ones((len(y), 1)), family=sm.families.Poisson(), offset=np.log(t)).fit(tol=1e-14, maxiter=200)
    out["cases"].append({"id": c["id"], "pearson_chi2": float(r.pearson_chi2), "df_resid": float(r.df_resid), "p": float(chi2.sf(r.pearson_chi2, r.df_resid)), "rate": float(np.exp(r.params[0]))})
json.dump(out, open(sys.argv[2], "w"), indent=1)
