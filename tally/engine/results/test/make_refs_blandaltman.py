# Synthetic paired readings and SciPy reference numbers for the Bland-Altman case in test/assoc.test.mjs, replacing the stored
# 1986 peak flow readings (unlicensed; tally/engine/DATA-AUDIT.md row 2). MIT, Copyright (c) 2026 Daniel Brady.
# Data: numpy default_rng(20261119); 17 true values uniform(170, 660); first meter = true + N(0, 20), second = true + N(2, 28),
# each rounded to a whole number. Run from this folder:  python3 -I make_refs_blandaltman.py
import json, numpy as np, scipy
from scipy import stats
g = np.random.default_rng(20261119)
true = g.uniform(170, 660, 17)
first = np.rint(true + g.normal(0, 20, 17)).astype(int); second = np.rint(true + g.normal(2, 28, 17)).astype(int)
d = (second - first).astype(float); n = len(d); bias = d.mean(); sd = d.std(ddof=1); z = stats.norm.ppf(0.975); t = stats.t.ppf(0.975, n - 1)
out = {"scipy": scipy.__version__, "first": first.tolist(), "second": second.tolist(), "bias": bias, "sd": sd,
       "biasCi": [bias - t * sd / np.sqrt(n), bias + t * sd / np.sqrt(n)], "lower": bias - z * sd, "upper": bias + z * sd,
       "seLimit": sd * np.sqrt(1 / n + z * z / (2 * (n - 1))), "p": stats.ttest_1samp(d, 0).pvalue}
print(json.dumps({k: (float(v) if isinstance(v, np.floating) else v) for k, v in out.items()}, indent=1))
