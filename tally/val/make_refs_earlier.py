"""Reference values for the "earlier numbers" conversions (tally/docs/design/2026-11-10 Earlier numbers step).

Writes tests/refs-earlier.json: each case names a conversion, its inputs and the value SciPy gives. The file is
committed, so tests/earlier.test.mjs runs without this environment. That test works every case out a second
time, in JavaScript, from the formula as the draft states it and the engine's own normal, t and chi-squared
functions (tally/source/web/stats.js), so each value is reached by two independent routes.

Nothing here is built into Tally yet: the cases are the known answers the build must reproduce, whichever way
Tally ends up computing them.

Validation only: SciPy checks Tally and is never bundled with it (docs/DECISIONS.md, 2026-10-18).
Run from tally/:  python -I val/make_refs_earlier.py
MIT License, Copyright (c) 2026 Daniel Brady.
"""
import json
import math
import pathlib

import scipy
from scipy import stats

OUT = pathlib.Path(__file__).resolve().parent.parent / 'tests' / 'refs-earlier.json'
cases = []


def add(fn, source, args, value):
    cases.append({'fn': fn, 'source': source, 'args': args, 'expect': value})


# 1. SD from a standard error: SD = SE x sqrt(n). Cochrane Handbook 6.5.2.2.
for se, n in [(0.5, 4), (1.2, 10), (0.031, 57), (2.75, 200), (10, 2)]:
    add('sdFromSe', 'Cochrane Handbook 6.5.2.2', {'se': se, 'n': n}, se * math.sqrt(n))

# 2. SD from a 95% confidence interval of one group's mean, t at every n. Cochrane Handbook 6.5.2.2.
for lo, hi, n in [(4.1, 6.3, 5), (10, 14, 12), (-0.8, 1.9, 25), (98.2, 101.4, 60), (0.52, 0.61, 150), (3, 9, 2)]:
    t = stats.t.ppf(0.975, n - 1)
    add('sdFromCi95', 'Cochrane Handbook 6.5.2.2', {'lower': lo, 'upper': hi, 'n': n}, math.sqrt(n) * (hi - lo) / (2 * t))

# 3. SD from median and quartiles. Wan and others 2014, doi:10.1186/1471-2288-14-135.
for q1, q3, n in [(4.2, 7.9, 10), (12, 20, 25), (0.31, 0.58, 60), (95, 140, 400), (1, 3, 5)]:
    z = stats.norm.ppf((0.75 * n - 0.125) / (n + 0.25))
    add('sdWanQuartiles', 'Wan and others 2014', {'q1': q1, 'q3': q3, 'n': n}, (q3 - q1) / (2 * z))

# 4. SD from median, lowest and highest. Wan and others 2014.
for lo, hi, n in [(2.0, 11.5, 10), (5, 45, 25), (0.1, 0.95, 60), (60, 210, 400), (1, 4, 5)]:
    z = stats.norm.ppf((n - 0.375) / (n + 0.25))
    add('sdWanRange', 'Wan and others 2014', {'min': lo, 'max': hi, 'n': n}, (hi - lo) / (2 * z))

# 5. Mean from median and quartiles. Luo and others 2018, equation 11, doi:10.1177/0962280216669183.
for q1, m, q3, n in [(4.2, 5.5, 7.9, 10), (12, 15, 20, 25), (0.31, 0.40, 0.58, 60), (95, 110, 140, 400)]:
    w = 0.7 + 0.39 / n
    add('meanLuoQuartiles', 'Luo and others 2018, eq. 11', {'q1': q1, 'median': m, 'q3': q3, 'n': n}, w * (q1 + q3) / 2 + (1 - w) * m)

# 6. Mean from median, lowest and highest. Luo and others 2018, equation 7.
for lo, m, hi, n in [(2.0, 5.5, 11.5, 10), (5, 15, 45, 25), (0.1, 0.40, 0.95, 60), (60, 110, 210, 400)]:
    w = 4 / (4 + n ** 0.75)
    add('meanLuoRange', 'Luo and others 2018, eq. 7', {'min': lo, 'median': m, 'max': hi, 'n': n}, w * (lo + hi) / 2 + (1 - w) * m)

# 7. A rough guess: SD = (highest - lowest) / 4. Tally's own rule (the guess is taken to span about 95%).
for lo, hi in [(18, 30), (0.2, 1.4), (40, 95)]:
    add('sdRough', "Tally's rule", {'lowest': lo, 'highest': hi}, (hi - lo) / 4)

# 8. One-sided upper 80% limit of a standard deviation with k degrees of freedom.
#    Browne 1995 as restated by Whitehead and others 2016, equation 2 (doi:10.1177/0962280215588241).
for s, k in [(1, 9), (1, 18), (1, 29), (1, 8), (2.4, 4), (0.37, 99), (5, 1)]:
    add('sdUpper80', 'Whitehead and others 2016, eq. 2', {'sd': s, 'df': k}, s * math.sqrt(k / stats.chi2.ppf(0.20, k)))

# 9. Standard deviation pooled within sets. NIST/SEMATECH e-Handbook, section 7.3.1.
for ns, sds in [([5, 5], [1.2, 1.9]), ([8, 12, 6], [3.1, 2.7, 4.0]), ([20, 3], [0.5, 2.5]), ([2, 2, 2, 2], [1, 2, 3, 4])]:
    num = sum((n - 1) * s * s for n, s in zip(ns, sds))
    den = sum(n - 1 for n in ns)
    add('sdPooled', 'NIST e-Handbook 7.3.1', {'ns': ns, 'sds': sds}, {'sd': math.sqrt(num / den), 'df': den})

# 10. 95% interval of a correlation (Fisher's z), used by the rule in section 4a of the draft.
for r, n in [(0.85, 20), (0.71, 20), (0.35, 45), (0.80, 40), (0.67, 150)]:
    z, h = math.atanh(r), stats.norm.ppf(0.975) / math.sqrt(n - 3)
    add('corrInterval95', "Fisher's z", {'r': r, 'n': n}, {'lower': math.tanh(z - h), 'upper': math.tanh(z + h)})

OUT.write_text(json.dumps({
    'made_by': 'val/make_refs_earlier.py',
    'versions': {'scipy': scipy.__version__},
    'cases': cases,
}, indent=1) + '\n', encoding='utf-8')
print(f'wrote {OUT} with {len(cases)} cases (SciPy {scipy.__version__})')
