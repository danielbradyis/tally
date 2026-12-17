# Makes the dissolution profiles of test/refs-f2boot.json (seeded; 12 units per product, 5 times).
# Case A: similar products, CV above 10 % at later points (plain f2 refused). Case B: f2 near 50.
# Case C: 12 reference and 15 test units (unequal), truncation at 85 %.
import json, numpy as np
rng = np.random.default_rng(20261119)
times = [10, 15, 20, 30, 45]
def prof(mu, cv, n):
    return [[round(float(min(110, max(0, m * (1 + cv * rng.standard_normal())))), 1) for m in mu] for _ in range(n)]
cases = {
  'A': (prof([35, 52, 64, 78, 88], 0.16, 12), prof([31, 47, 60, 75, 87], 0.16, 12), False),
  'B': (prof([40, 58, 70, 84, 92], 0.07, 12), prof([28, 44, 56, 72, 85], 0.07, 12), False),
  'C': (prof([45, 65, 80, 90, 95], 0.09, 12), prof([40, 60, 76, 88, 94], 0.09, 15), True),
}
json.dump({'times': times, 'cases': {k: {'ref': r, 'test': t, 'truncateAt85': tr} for k, (r, t, tr) in cases.items()}}, open('f2-data.json', 'w'))
