# Reference numbers for tally/engine/results, from SciPy and statsmodels (BSD), written independently
# of the module. Run: python3 -I make_refs.py > refs.json   (SciPy 1.18.1, statsmodels 0.15.0)
import json, math
import numpy as np
from scipy import stats, optimize
from statsmodels.stats.oneway import anova_oneway
from statsmodels.stats.multitest import multipletests

# Example data, invented for the tests (not measured): one value per vial.
fly_climb = {"saline": [62.0, 55.5, 70.1, 58.3, 66.0, 60.2], "B. subtilis": [48.2, 51.7, 44.9, 57.3, 40.1, 50.6]}
fly_fat = {"Canton-S": [0.142, 0.131, 0.155, 0.149, 0.138], "GAL4>UAS-lipX": [0.171, 0.188, 0.164, 0.179, 0.193], "Mutant line": [0.121, 0.109, 0.133, 0.102, 0.140]}
lognormal = {"control": [12.1, 15.3, 9.8, 20.4, 13.7], "treated": [25.2, 31.8, 19.9, 44.1, 28.6, 36.0]}

def welch(a, b, level=0.95):
    r = stats.ttest_ind(b, a, equal_var=False)
    ci = r.confidence_interval(level)
    return {"diff": float(np.mean(b) - np.mean(a)), "t": float(r.statistic), "df": float(r.df), "p": float(r.pvalue), "ci": [float(ci.low), float(ci.high)]}

def hedges(a, b, level=0.95):
    n1, n2 = len(a), len(b); df = n1 + n2 - 2
    sp = math.sqrt(((n1 - 1) * np.var(a, ddof=1) + (n2 - 1) * np.var(b, ddof=1)) / df)
    d = (np.mean(b) - np.mean(a)) / sp; k = math.sqrt(1 / n1 + 1 / n2); t = d / k
    J = math.exp(math.lgamma(df / 2) - math.log(math.sqrt(df / 2)) - math.lgamma((df - 1) / 2))
    f = lambda q: optimize.brentq(lambda nc: stats.nct.cdf(t, df, nc) - q, t - 6, t + 6, xtol=1e-13)
    return {"g": d * J, "ci": [f(1 - (1 - level) / 2) * k * J, f((1 - level) / 2) * k * J]}

def resid_sw(groups):
    r = []
    for g in groups:
        g = np.asarray(g, float); r += list((g - g.mean()) / g.std(ddof=1))
    w = stats.shapiro(r); return {"W": float(w.statistic), "p": float(w.pvalue)}

out = {}
a, b = fly_climb["saline"], fly_climb["B. subtilis"]
out["welch_fly"] = {"data": fly_climb, **welch(a, b), "hedges": hedges(a, b), "sw": resid_sw([a, b])}
la, lb = np.log(lognormal["control"]), np.log(lognormal["treated"])
w = welch(la, lb)
out["welch_log"] = {"data": lognormal, "ratio": math.exp(w["diff"]), "ci": [math.exp(c) for c in w["ci"]], "t": w["t"], "df": w["df"], "p": w["p"],
                    "raw": welch(lognormal["control"], lognormal["treated"])}

# Welch ANOVA, pairwise Welch t with Holm, Bonferroni intervals, Games-Howell from the studentised range
G = list(fly_fat.values()); k = len(G)
an = anova_oneway(G, use_var="unequal", welch_correction=True)
pairs = []
for i in range(k):
    for j in range(i + 1, k):
        w = welch(G[i], G[j]); wb = welch(G[i], G[j], 1 - 0.05 / 3)
        va, vb = np.var(G[i], ddof=1) / len(G[i]), np.var(G[j], ddof=1) / len(G[j]); se = math.sqrt(va + vb)
        df = (va + vb) ** 2 / (va ** 2 / (len(G[i]) - 1) + vb ** 2 / (len(G[j]) - 1))
        q = abs(w["diff"]) / (se / math.sqrt(2)); crit = stats.studentized_range.ppf(0.95, k, df) / math.sqrt(2)
        pairs.append({"of": [j, i], "diff": w["diff"], "ci": w["ci"], "p": w["p"], "bonfCi": wb["ci"],
                      "gh": {"p": float(stats.studentized_range.sf(q, k, df)), "ci": [w["diff"] - crit * se, w["diff"] + crit * se]}})
holm = multipletests([p["p"] for p in pairs], method="holm")[1]
for p, h in zip(pairs, holm): p["pHolm"] = float(h)
ctl = []
for j in (1, 2):
    w = welch(G[0], G[j]); ctl.append({"of": [j, 0], "p": w["p"]})
for p, h in zip(ctl, multipletests([p["p"] for p in ctl], method="holm")[1]): p["pHolm"] = float(h)
out["welch_anova_fly"] = {"data": fly_fat, "F": float(an.statistic), "df": [float(an.df[0]), float(an.df[1])], "p": float(an.pvalue), "pairs": pairs, "control0": ctl, "sw": resid_sw(G)}

# Mann-Whitney exact (no ties) and with ties; Hodges-Lehmann shift
mw = stats.mannwhitneyu(b, a, alternative="two-sided", method="exact")
diffs = sorted(x - y for x in b for y in a)
out["mann_whitney_fly"] = {"data": fly_climb, "U": float(mw.statistic), "p": float(mw.pvalue), "hl": float(np.median(diffs)), "ps": float(mw.statistic) / 36}
tied = {"saline": [3, 4, 4, 5, 6, 6, 7], "B. subtilis": [1, 2, 2, 3, 4, 4]}
mt = stats.mannwhitneyu(tied["B. subtilis"], tied["saline"], alternative="two-sided", method="asymptotic", use_continuity=True)
# exact conditional p with ties: every split of the pooled midranks (C(13, 6) = 1716), two-sided as twice the smaller tail
pt = stats.permutation_test((tied["B. subtilis"], tied["saline"]), lambda x, y: stats.mannwhitneyu(x, y, method="asymptotic").statistic,
                            permutation_type="independent", alternative="less", n_resamples=np.inf)
pg = stats.permutation_test((tied["B. subtilis"], tied["saline"]), lambda x, y: stats.mannwhitneyu(x, y, method="asymptotic").statistic,
                            permutation_type="independent", alternative="greater", n_resamples=np.inf)
td = sorted(x - y for x in tied["B. subtilis"] for y in tied["saline"])
out["mann_whitney_ties"] = {"data": tied, "U": float(mt.statistic), "p_normal_cc": float(mt.pvalue),
                            "p_exact": float(min(1, 2 * min(pt.pvalue, pg.pvalue))), "hl": float(np.median(td))}
print(json.dumps(out, indent=1))
