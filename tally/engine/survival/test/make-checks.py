# Second route for the numbers that have no stored R value: own NumPy code written separately from
# survival.mjs (explicit risk sets at every event time, the proportional-hazards test as the full
# score test of a model with the extra columns x g(t), profile limits by bisection, Kaplan-Meier
# by the product formula). Not an independent tool: it checks the arithmetic, not the conventions.
# Run from tally/engine/survival:  python3 test/make-checks.py   (needs NumPy only)
import csv, json, math, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
FLY = os.path.join(HERE, '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv')

def pl(beta, start, stop, event, X, strata, g=None, efron=True):
    """Log partial likelihood, score, information. With g: columns [X, X*g(t)] at each event time."""
    p = X.shape[1] * (2 if g is not None else 1)
    ll, U, I = 0.0, np.zeros(p), np.zeros((p, p))
    for s in np.unique(strata):
        m = strata == s
        for t in np.unique(stop[m & (event == 1)]):
            Z = np.hstack([X, X * g(t)]) if g is not None else X
            r = np.exp(Z @ beta)
            risk = m & (start < t) & (stop >= t)
            dead = m & (stop == t) & (event == 1)
            d = int(dead.sum())
            for k in range(d):
                w = r * risk - ((k / d) if efron else 0.0) * r * dead
                phi = w.sum(); mean = (w[:, None] * Z).sum(0) / phi
                ll -= math.log(phi); U -= mean; I += (Z.T * w) @ Z / phi - np.outer(mean, mean)
            ll += (Z[dead] @ beta).sum(); U += Z[dead].sum(0)
    return ll, U, I

def newton(args, p, fixed=None):
    b = np.zeros(p)
    if fixed: b[fixed[0]] = fixed[1]
    free = [j for j in range(p) if not fixed or j != fixed[0]]
    ll, U, I = pl(b, *args)
    for _ in range(200):
        if not free: break
        step = np.linalg.solve(I[np.ix_(free, free)], U[free])
        while True:   # halve a step that lowers the likelihood
            trial = b.copy(); trial[free] += step
            with np.errstate(all='ignore'): new = pl(trial, *args)
            if np.isfinite(new[0]) and new[0] >= ll - 1e-12: break
            step = step / 2
        b, (ll, U, I) = trial, new
        if np.abs(step).max() < 1e-13: break
    return b, ll

def km(start, stop, event):
    out, S, v = {}, 1.0, 0.0
    for t in np.unique(stop):
        n = ((start < t) & (stop >= t)).sum(); d = ((stop == t) & (event == 1)).sum()
        if d: S *= 1 - d / n; v += d / (n * (n - d)) if n > d else math.inf
        out[float(t)] = (S, v)
    return out

def transforms(start, stop, event):
    k = km(start, stop, event); ts = sorted(k); before = {t: (1.0 if i == 0 else k[ts[i - 1]][0]) for i, t in enumerate(ts)}
    srt = np.sort(stop); rank = {float(t): (np.searchsorted(srt, t, 'left') + 1 + np.searchsorted(srt, t, 'right')) / 2 for t in np.unique(stop)}
    return {'identity': lambda t: t, 'km': lambda t: 1 - before[float(t)], 'rank': lambda t: rank[float(t)]}

def case(start, stop, event, X, strata, names):
    args = (start, stop, event, X, strata); p = X.shape[1]
    b, ll = newton(args, p); cov = np.linalg.inv(pl(b, *args)[2]); se = np.sqrt(np.diag(cov))
    out = {'coef': b.tolist(), 'se': se.tolist(), 'logLik': ll, 'profile': {}, 'zph': {}}
    cut = 3.841458820694124  # chi-squared(1) 0.95 quantile
    for j, name in enumerate(names):
        lim = []
        for sign in (-1, 1):
            f = lambda v: 2 * (ll - newton(args, p, (j, v))[1]) - cut
            lo, hi = b[j], b[j] + sign * 1.959963984540054 * se[j]
            while f(hi) < 0: hi += sign * se[j]
            for _ in range(60):
                mid = (lo + hi) / 2
                if f(mid) > 0: hi = mid
                else: lo = mid
            lim.append((lo + hi) / 2)
        out['profile'][name] = {'lower': lim[0], 'upper': lim[1], 'lr': 2 * (ll - newton(args, p, (j, 0.0))[1])}
    for tr, g in transforms(start, stop, event).items():
        _, U, I = pl(np.concatenate([b, np.zeros(p)]), *args, g=g)
        res = {'global': float(U @ np.linalg.solve(I, U))}
        for j, name in enumerate(names):   # one extra column at a time: the others' rows and columns left out
            keep = list(range(p)) + [p + j]
            res[name] = float(U[keep] @ np.linalg.solve(I[np.ix_(keep, keep)], U[keep]))
        out['zph'][tr] = res
    return out

rows = [r for r in csv.DictReader(open(FLY, encoding='utf8')) if not (float(r['hours']) <= 3 and r['dead'] == '1')]
stop = np.array([float(r['hours']) for r in rows]); event = np.array([int(r['dead']) for r in rows])
mut = np.array([float(r['genotype'] == 'Rel[E20]') for r in rows]); inf = np.array([float(r['treatment'] == 'P. rettgeri') for r in rows])
exp = np.array([int(r['experiment']) for r in rows]); start = np.full(len(rows), -np.inf)
X = np.column_stack([mut, inf, mut * inf])
checks = {'fly.interaction': case(start, stop, event, X, exp, ['mut', 'infected', 'mut:infected'])}
m = inf == 1
checks['fly.infected'] = case(start[m], stop[m], event[m], mut[m][:, None], exp[m], ['mut'])
g = (mut == 0) & (inf == 1); k = km(start[g], stop[g], event[g]); z = 1.959963984540054
checks['fly.km.w1118.infected'] = {'time': sorted(k), 'survival': [k[t][0] for t in sorted(k)], 'se': [k[t][0] * math.sqrt(k[t][1]) for t in sorted(k)],
    'lower': [k[t][0] ** math.exp(z * math.sqrt(k[t][1]) / abs(math.log(k[t][0]))) for t in sorted(k)],
    'upper': [k[t][0] ** math.exp(-z * math.sqrt(k[t][1]) / abs(math.log(k[t][0]))) for t in sorted(k)]}
# three groups, no tied times, two strata: the log-rank statistic equals the Cox score test of two indicators
rng = np.random.default_rng(20261119); n = 90
grp = np.repeat([0, 1, 2], 30); st = np.tile([1, 2], 45); t3 = rng.permutation(n) + 1.0 + grp * rng.random(n) * 0.5
t3 = np.array(sorted(set(np.round(t3, 6))))[:n] if len(set(np.round(t3, 6))) >= n else t3
rng.shuffle(t3); ev3 = (rng.random(n) < 0.7).astype(int)
X3 = np.column_stack([(grp == 1) * 1.0, (grp == 2) * 1.0]); _, U0, I0 = pl(np.zeros(2), np.full(n, -np.inf), t3, ev3, X3, st)
checks['logrank.three'] = {'time': t3.tolist(), 'event': ev3.tolist(), 'group': grp.tolist(), 'strata': st.tolist(), 'coxScore': float(U0 @ np.linalg.solve(I0, U0))}
json.dump({'source': 'own NumPy code, test/make-checks.py (second route, not an independent tool)', 'numpy': np.__version__, 'checks': checks},
          open(os.path.join(HERE, 'checks.json'), 'w'), indent=1)
print('written', {k: list(v)[:4] for k, v in checks.items()})
