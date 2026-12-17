"""Independent reference for papers-cases.mjs (SciPy 1.18; from the Cochrane Handbook 6.5.2 formulas and Browne 1995, not from the engine).
Run: python3 papers-ref.py > papers-ref.out.json
Browne 1995: upper one-sided 80% limit of an SD = s sqrt((n - 1) / chi2.ppf(0.2, n - 1)).
Wan 2014 C3 (median_iqr): SD = (q3 - q1) / (2 Phi^-1((0.75 n - 0.125) / (n + 0.25))).
"""
import json, math
from scipy import stats

def browne(s, n): return s * math.sqrt((n - 1) / stats.chi2.ppf(0.2, n - 1))
out = {}
def diff(lo, up, lvl, n1, n2):
    t = stats.t.ppf(1 - (1 - lvl) / 2, n1 + n2 - 2)
    sd = (up - lo) / (2 * t) / math.sqrt(1 / n1 + 1 / n2)
    return sd, browne(sd, n1 + n2 - 1)
sd, up = diff(1.2, 4.8, .95, 12, 15); out['diff_ci_95'] = dict(sd=sd, sdUpper=up)
sd, up = diff(-.5, 3.5, .90, 30, 8); out['diff_ci_90_unequal'] = dict(sd=sd, sdUpper=up)
def pool(g):
    df = sum(n - 1 for n, s in g); sp = math.sqrt(sum((n - 1) * s * s for n, s in g) / df); return sp, df + 1
sp, ne = pool([(10, 2.0), (14, 2.6), (8, 1.7)]); out['pooled_equal'] = dict(sd=sp, sdPooled=sp, sdUpper=browne(sp, ne))
sp, ne = pool([(10, 1.0), (12, 2.5)]); out['pooled_2x'] = dict(sd=2.5, sdPooled=sp, sdUpper=browne(2.5, ne))
out['paired_r_given'] = dict(sd=math.sqrt(16 + 25 - 2 * .7 * 20))
out['paired_r_unknown'] = dict(sd=math.sqrt(16 + 25 - 2 * .5 * 20))
sd = 2.4 * math.sqrt(14) / 3.1; out['paired_t'] = dict(sd=sd, sdUpper=browne(sd, 14))
sd = 1.5 * math.sqrt(12); out['se_browne'] = dict(sd=sd, sdUpper=browne(sd, 12))
t = stats.t.ppf(.975, 19); sd = math.sqrt(20) * 4 / (2 * t); out['ci_browne'] = dict(sd=sd, sdUpper=browne(sd, 20))
sd = (13 - 8) / (2 * stats.norm.ppf((0.75 * 30 - 0.125) / (30 + 0.25))); out['median_iqr'] = dict(sd=sd, sdUpper=browne(sd, 30))
sd = 1.5 * math.sqrt(12); out['wells_counted'] = dict(sd=sd, sdUpper=browne(sd, 12))
out['wells_no_unit_n'] = dict(sd=1.5 * 6)
out['pct'] = dict(p=.35)
out['rate'] = dict(rate=42 / (7 * 3))
h = math.log(2) / 12; out['surv_median'] = dict(hazard=h, share=1 - math.exp(-h * 24))
out['surv_share'] = dict(hazard=-math.log(1 - .4) / 30, share=.4)
print(json.dumps(out, indent=1))
