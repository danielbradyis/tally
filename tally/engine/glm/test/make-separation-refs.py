# Makes separation-refs.json: python3 make-separation-refs.py   (SciPy 1.18.1 linprog, HiGHS)
# Random small binary datasets, each labelled by linear programming, independent of any model fit:
# separation (complete or quasi-complete) exists when some direction d has s_i x_i'd >= 0 for every
# row and > 0 for one (s_i = +1 for an event, -1 for none); it is complete when all can be > 0.
import json, numpy as np
from scipy.optimize import linprog
rng = np.random.default_rng(5)
out = []
for t in range(320):
    n = int(rng.integers(6, 25)); p = int(rng.integers(1, 4))
    kind = rng.integers(0, 3)
    X = np.round(rng.normal(0, 1, (n, p)), 1) if kind else rng.integers(0, 3, (n, p)).astype(float)
    b = rng.normal(0, 2, p); eta = X @ b + rng.normal(0, 1)
    noise = [0.0, 0.3, 1.0][int(rng.integers(0, 3))]
    y = (eta + rng.normal(0, 1, n) * noise > 0).astype(int)
    if y.min() == y.max(): continue
    A = np.column_stack([np.ones(n), X])
    if np.linalg.matrix_rank(A) < p + 1: continue
    s = 2 * y - 1; M = s[:, None] * A
    r = linprog(-M.sum(0), A_ub=np.vstack([-M, M]), b_ub=np.concatenate([np.zeros(n), np.ones(n)]), bounds=[(None, None)] * (p + 1), method='highs')
    sep = -r.fun > 1e-7
    # complete: max t with M d >= t, t <= 1, |d| bounded
    c = np.zeros(p + 2); c[-1] = -1
    r2 = linprog(c, A_ub=np.column_stack([-M, np.ones(n)]), b_ub=np.zeros(n), bounds=[(-1e3, 1e3)] * (p + 1) + [(None, 1)], method='highs')
    comp = -r2.fun > 1e-7
    out.append(dict(X=X.tolist(), y=y.tolist(), truth='complete' if comp else 'quasi' if sep else 'none'))
import os
json.dump(dict(made='make-separation-refs.py; SciPy linprog (HiGHS)', cases=out), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'separation-refs.json'), 'w'), separators=(',', ':'))
print(len(out), {k: sum(1 for o in out if o['truth'] == k) for k in ('none', 'quasi', 'complete')})
