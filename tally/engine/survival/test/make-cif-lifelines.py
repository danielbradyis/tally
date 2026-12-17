"""Adds lifelines AalenJohansenFitter values for the untied case to cif-checks.json (run after make-cif-checks.R).
lifelines is used for numbers only. Untied times, so lifelines' jitter for ties never acts."""
import json, warnings
import numpy as np
from lifelines import AalenJohansenFitter, __version__
d = json.load(open("cif-checks.json"))
u = d["untied"]["data"]
out = {}
for cause in (1, 2):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        a = AalenJohansenFitter(calculate_variance=True).fit(np.array(u["time"], float), np.array(u["status"]), event_of_interest=cause)
    cif = a.cumulative_density_
    out[str(cause)] = {"time": [float(t) for t in cif.index], "est": [float(v) for v in cif.iloc[:, 0]],
                       "var": [float(v) for v in np.ravel(a.variance_.values)]}
d["untied"]["lifelines"] = {"version": __version__, "curves": out}
json.dump(d, open("cif-checks.json", "w"))
