# statsmodels reference numbers for tally/engine/power, two Poisson rates (19 November 2026).
# Run: python3 -I make_statsmodels_reference.py  (writes statsmodels_reference.json). statsmodels is BSD-3: numbers only.
# statsmodels tests rate1 / rate2 against `value` (1 here); method_var 'alt' = variance at the alternative under both
# hypotheses (Zhu and Lakkis 2014 method 1), the engine's method. Its one-sided 'smaller' / 'larger' name the direction of
# rate1 / rate2; the engine's one-sided test runs in the direction of the effect, so the matching side is picked below.
import json, math, statsmodels
from statsmodels.stats.rates import power_poisson_ratio_2indep as pw
cases = []
grid = [dict(rate1=2, rate2=3, n1=40), dict(rate1=1, rate2=1.5, n1=40, exposure=2), dict(rate1=1, rate2=0.6, n1=30, n2=60, exposure=1.5),
        dict(rate1=0.5, rate2=0.8, n1=50, dispersion=1.5), dict(rate1=4, rate2=2.5, n1=12, n2=18), dict(rate1=0.1, rate2=0.05, n1=400, exposure=3)]
for i, g in enumerate(grid):
    n2 = g.get('n2', g['n1']); kw = dict(rate1=g['rate1'], rate2=g['rate2'], nobs1=g['n1'], nobs_ratio=n2 / g['n1'], exposure=g.get('exposure', 1),
                                          dispersion=g.get('dispersion', 1), value=1, alpha=0.05, method_var='alt')
    args = {k: v for k, v in g.items()}
    cases.append(dict(id=f'pois.p.{i+1}', fn='poissonRatesPower', args=[args], expect=dict(power=float(pw(**kw, alternative='two-sided').power)), tol=1e-9,
                      source='statsmodels power_poisson_ratio_2indep(method_var=alt), two-sided'))
    side = 'smaller' if g['rate1'] < g['rate2'] else 'larger'
    cases.append(dict(id=f'pois.p.{i+1}.one', fn='poissonRatesPower', args=[dict(args, sides=1)], expect=dict(power=float(pw(**kw, alternative=side).power)), tol=1e-9,
                      source='statsmodels power_poisson_ratio_2indep(method_var=alt), one-sided in the direction of the effect'))
# n: the smallest whole n1 (n2 = allocation n1, whole) whose statsmodels power reaches the target
for i, g in enumerate([dict(rate1=2, rate2=3), dict(rate1=1, rate2=0.6, allocation=2, exposure=1.5), dict(rate1=0.5, rate2=0.8, dispersion=1.5, power=0.9),
                         dict(rate1=1, rate2=0.633, allocation=1.5), dict(rate1=2, rate2=2.9, allocation=0.7, exposure=1.3),
                         dict(rate1=1, rate2=0.3, allocation=0.05), dict(rate1=1, rate2=0.3, allocation=0.05, power=0.9)]):
    k = g.get('allocation', 1); want = g.get('power', 0.8)
    f = lambda n1: float(pw(rate1=g['rate1'], rate2=g['rate2'], nobs1=n1, nobs_ratio=math.ceil(k * n1 - 1e-9) / n1, exposure=g.get('exposure', 1),
                            dispersion=g.get('dispersion', 1), value=1, alpha=0.05, method_var='alt', alternative='two-sided').power)
    n1 = 1
    while f(n1) < want: n1 += 1
    cases.append(dict(id=f'pois.n.{i+1}', fn='poissonRatesN', args=[g], expect=dict(n1=n1, n2=math.ceil(k * n1 - 1e-9), power=f(n1)), tol=1e-9,
                      source='statsmodels power_poisson_ratio_2indep, smallest whole n1 reaching the target'))
json.dump(dict(meta=dict(made='2026-11-19', statsmodels=statsmodels.__version__), cases=cases), open('statsmodels_reference.json', 'w'), indent=0)
print(len(cases), 'cases')
