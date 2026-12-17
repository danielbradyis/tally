"""Independent SciPy reference for the two cases of tests/sample-size-designs-page.test.mjs that were refusals and are now sized
(plan-novice L7b, 10 Dec 2026). Run: python3 size-outside-cases-ref.py   Output saved in size-outside-cases-ref.txt.
Inputs are the planning values the page reports for "Not sure" (w 0.3, 2 outcomes; f 0.25), alpha 0.05, power 0.80.
Power is the noncentral chi-square / F tail with noncentrality N * effect^2 (Cohen 1988)."""
import math
from scipy import stats

alpha, power = 0.05, 0.80

def n_chisq(w, df):
    crit = stats.chi2.ppf(1 - alpha, df)
    n = 2
    while stats.ncx2.sf(crit, df, n * w * w) < power:
        n += 1
    return n

def n_anova_total(f, df1, cells):
    n = cells + 2
    while True:
        df2 = n - cells
        crit = stats.f.ppf(1 - alpha, df1, df2)
        if stats.ncf.sf(crit, df1, df2, n * f * f) >= power:
            return n
        n += 1

# outside-chisq: 3 groups x 2 outcomes, df = (3-1)*(2-1) = 2, w = 0.3
N = n_chisq(0.3, 2)
print('chisq 3 groups, 2 outcomes, w 0.3: total', N, 'per group', math.ceil(N / 3))
# outside-twoway: 2 x 2 factorial, main effect df 1, f 0.25, four cells
N = n_anova_total(0.25, 1, 4)
print('two-way 2x2, main effect f 0.25: total', N, 'per cell', math.ceil(N / 4))
