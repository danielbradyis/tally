"""Independent reference for samplesize-l2-cases.mjs (SciPy only; written from the published formulas, not from the engine).
Run: python3 samplesize-l2-ref.py > samplesize-l2-ref.out.json
 - t designs: smallest n with noncentral-t power >= target, per pair at alpha / pairs (Bonferroni)
 - proportions: pooled z n, then Fleiss, Tytun and Ury 1980 continuity correction
 - survival: Schoenfeld events, n = events / mean event share (HR from ln(1-p)), as the engine's survivalN
 - loss: ceil(n / (1 - loss)); design effect: Donner and Klar 2000, Eldridge 2006, Teerenstra 2008
"""
import json, math
from scipy import stats

def t_n(d, alpha, power, kind):
    n = 2
    while True:
        df = 2 * n - 2 if kind == 'two' else n - 1
        nc = d * math.sqrt(n / 2) if kind == 'two' else d * math.sqrt(n)
        tc = stats.t.ppf(1 - alpha / 2, df)
        pw = stats.nct.sf(tc, df, nc) + stats.nct.cdf(-tc, df, nc)
        if pw >= power: return n
        n += 1

def prop_n(p1, p2, alpha, power):
    za, zb = stats.norm.ppf(1 - alpha / 2), stats.norm.ppf(power)
    pb = (p1 + p2) / 2
    n = (za * math.sqrt(2 * pb * (1 - pb)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2
    d = abs(p1 - p2)
    return math.ceil(n / 4 * (1 + math.sqrt(1 + 4 / (n * d))) ** 2 - 1e-9)

def surv_n(c, t, alpha, power):
    hr = math.log(1 - t) / math.log(1 - c)
    events = 4 * (stats.norm.ppf(1 - alpha / 2) + stats.norm.ppf(power)) ** 2 / math.log(hr) ** 2
    return math.ceil(events / ((c + t) / 2) / 2 - 1e-9)   # per group, equal allocation

ceil = lambda x: math.ceil(x - 1e-9)
loss = lambda n, l: ceil(n / (1 - l))
out = {}
n = t_n(1, 0.05, 0.8, 'two'); out['loss_groups_10'] = dict(perGroup=n, perGroupFinal=loss(n, .1), totalFinal=2 * loss(n, .1))
n = t_n(0.75, 0.05 / 3, 0.9, 'two'); out['loss_groups_15_90'] = dict(perGroup=n, perGroupFinal=loss(n, .15), totalFinal=3 * loss(n, .15))
n = t_n(0.5, 0.05, 0.8, 'paired' if False else 'one'); out['loss_paired_20'] = dict(perGroup=n, perGroupFinal=loss(n, .2), totalFinal=loss(n, .2))
n = prop_n(.3, .5, .05, .8); out['loss_props_10'] = dict(perGroup=n, perGroupFinal=loss(n, .1), totalFinal=2 * loss(n, .1))
n = prop_n(.3, .5, .05, .8)
for name, de in (('holders_props', 1 + 24 * .05), ('holders_props_cv', 1 + ((.4 ** 2 + 1) * 25 - 1) * .05)):
    h = ceil(n * de / 25); out[name] = dict(perGroup=h, deff=de, perGroupIndividual=n, total=2 * h, totalSubjects=2 * h * 25)
n = surv_n(.5, .25, .05, .8); de = 1 + 5 * .2; h = ceil(n * de / 6)
out['holders_survival'] = dict(perGroup=h, deff=de, perGroupIndividual=n, total=2 * h, totalSubjects=2 * h * 6)
n = prop_n(.4, .6, .05, .8); de = 1 + 4 * .3 + 5 * 3 * .1; h = ceil(n * de / 20)
out['three_level_props'] = dict(perGroup=h, deff=de, perGroupIndividual=n, total=2 * h, totalSubjects=2 * h * 20)
# holders as means: t on holder means, SD sqrt((1 + (m-1) icc)/m)
def holders(diff, m, icc):
    sd = math.sqrt((1 + (m - 1) * icc) / m); return t_n(diff / sd, 0.05, 0.8, 'two')
h = holders(3, 5, .1); out['holders_floor'] = dict(perGroupBeforeFloor=h, perGroup=max(4, h), total=2 * max(4, h))
h = holders(1, 4, .2); out['holders_loss'] = dict(perGroup=h, perGroupFinal=loss(h, .1), totalFinal=2 * loss(h, .1))
print(json.dumps(out, indent=1))
