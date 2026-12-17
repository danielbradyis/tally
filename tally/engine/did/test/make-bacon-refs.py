# Independent check for the Goodman-Bacon decomposition: random balanced panels; the two-way coefficient by
# OLS with unit and period dummies (numpy lstsq), and every 2 x 2 comparison as an OLS two-way regression on
# its own subsample. The engine's weights must make the weighted sum equal the first (identity), and its
# estimates must equal the second. Run: python3 make-bacon-refs.py  (writes bacon-refs.json)
import json, numpy as np
rng = np.random.default_rng(20261119)
def twfe(y, D, units, times):
    uu, tt = sorted(set(units)), sorted(set(times))
    cols = [D] + [[1.0 if u == a else 0.0 for u in units] for a in uu] + [[1.0 if t == b else 0.0 for t in times] for b in tt[1:]]
    X = np.array(cols, float).T
    return float(np.linalg.lstsq(X, np.array(y, float), rcond=None)[0][0])
cases = []
for k, (T, starts, sizes) in enumerate([(8, [3, 5, 7, 0], [4, 6, 5, 7]), (6, [2, 4, 0], [3, 3, 3]), (7, [1, 4, 6, 0], [3, 5, 4, 5]), (5, [3, 5, 0], [5, 4, 6]), (9, [4, 7], [6, 8])]):
    rows = []; uid = 0
    for g, m in zip(starts, sizes):
        for _ in range(m):
            uid += 1; a = rng.normal()
            for t in range(1, T + 1):
                rows.append((uid, t, g, a + 0.3 * t + (1.5 + 0.4 * (t - g)) * (g > 0 and t >= g) + rng.normal(0, .7)))
    ids, ts, gs, ys = map(list, zip(*rows))
    D = [1.0 if (g > 0 and t >= g) else 0.0 for g, t in zip(gs, ts)]
    c = {'id': ids, 't': ts, 'g': gs, 'y': ys, 'twfe': twfe(ys, D, ids, ts), 'subs': []}
    cohorts = sorted(set(gs), key=lambda v: (v == 0, v))
    for K in cohorts:
        for L in cohorts:
            if K == L: continue
            def sub(tmin, tmax, treated, control):
                idx = [i for i in range(len(ids)) if gs[i] in (treated, control) and tmin <= ts[i] <= tmax]
                Dd = [1.0 if (gs[i] == treated and ts[i] >= treated) else 0.0 for i in idx]
                return twfe([ys[i] for i in idx], Dd, [ids[i] for i in idx], [ts[i] for i in idx])
            if L == 0 and K > 1: c['subs'].append({'type': 'treated-vs-never', 'treated': K, 'control': 0, 'estimate': sub(1, T, K, 0)})
            if K > 0 and L > 0 and K < L:
                if K > 1: c['subs'].append({'type': 'earlier-vs-later', 'treated': K, 'control': L, 'estimate': sub(1, L - 1, K, L)})
                c['subs'].append({'type': 'later-vs-earlier', 'treated': L, 'control': K, 'estimate': sub(K, T, L, K)})
    cases.append(c)
json.dump({'note': 'numpy lstsq with dummies; seed 20261119', 'cases': cases}, open('bacon-refs.json', 'w'))
print(len(cases), [len(c['subs']) for c in cases])
