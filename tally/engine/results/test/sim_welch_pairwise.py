# Simulation for the QUESTIONS.md entry "Welch's ANOVA: which pairwise procedure leads, and an overall effect size"
# (19 November 2026). Not part of the engine or its tests. Run: python3 sim_welch_pairwise.py  (numpy, scipy)
# Part 1: family-wise error, simultaneous coverage and power of Holm on pairwise Welch t (all pairs, or each
#         against a control) with Bonferroni intervals, against Games-Howell. Normal data, alpha 0.05.
# Part 2: coverage and width of the noncentral-F interval for an overall effect size (eta squared) from Welch's F.
import json, sys, itertools
import numpy as np
from scipy import stats, special

SEED, ALPHA = 20261119, 0.05
R1 = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
R2 = int(sys.argv[2]) if len(sys.argv) > 2 else 4000
rng = np.random.default_rng(SEED)

# Studentised range 95% point by df, interpolated in 1/df (checked against direct values below).
U = np.linspace(1 / 2000, 1 / 1.9, 160)
QTAB = {k: np.array([stats.studentized_range.ppf(1 - ALPHA, k, 1 / u) for u in U]) for k in (3, 4, 5, 6)}
def qcrit(k, df): return np.interp(1 / df, U, QTAB[k])

def n_pattern(name, k):
    if name == 'u': return np.round(np.linspace(3, 10, k)).astype(int)
    return np.full(k, int(name[1:]))
def sd_pattern(name, k):
    return {'eq': np.ones(k), 'inc': np.linspace(1, 4, k), 'dec': np.linspace(4, 1, k)}[name]

def draw(ns, sds, mus, R):
    xs = [rng.normal(mu, sd, (R, n)) for n, sd, mu in zip(ns, sds, mus)]
    return np.array([x.mean(1) for x in xs]), np.array([x.var(1, ddof=1) for x in xs])

def holm_reject(p):  # p: (m, R); True where the Holm-adjusted p < alpha
    m = p.shape[0]; order = np.argsort(p, 0); ps = np.take_along_axis(p, order, 0)
    adj = np.maximum.accumulate(ps * (m - np.arange(m))[:, None], 0)
    out = np.empty_like(adj); np.put_along_axis(out, order, adj, 0)
    return out < ALPHA

def pairwise(ns, sds, mus, R):
    k = len(ns); m, v = draw(ns, sds, mus, R)
    pairs = list(itertools.combinations(range(k), 2))
    res = {}
    t = []; df = []; err = []
    for i, j in pairs:
        va, vb = v[i] / ns[i], v[j] / ns[j]; se = np.sqrt(va + vb)
        d = (va + vb) ** 2 / (va ** 2 / (ns[i] - 1) + vb ** 2 / (ns[j] - 1))
        t.append((m[j] - m[i]) / se); df.append(d); err.append((m[j] - m[i] - (mus[j] - mus[i])) / se)
    t, df, err = np.array(t), np.array(df), np.array(err)
    p = 2 * stats.t.sf(np.abs(t), df)
    true_null = np.array([mus[i] == mus[j] for i, j in pairs])
    ctl = np.array([i == 0 for i, j in pairs])
    rej = {'holm_all': holm_reject(p), 'gh_all': np.abs(t) * np.sqrt(2) > qcrit(k, df)}
    rc = np.zeros_like(rej['holm_all']); rc[ctl] = holm_reject(p[ctl]); rej['holm_ctl'] = rc
    gc = np.zeros_like(rc); gc[ctl] = rej['gh_all'][ctl]; rej['gh_ctl'] = gc  # Games-Howell read on the control pairs only
    for name, r in rej.items():
        fam = ctl if name.endswith('ctl') else np.ones(len(pairs), bool)
        tn, ta = fam & true_null, fam & ~true_null
        res[name] = {'fwer': float(r[tn].any(0).mean()) if tn.any() else None,
                     'power_any': float(r[ta].any(0).mean()) if ta.any() else None,
                     'power_mean': float(r[ta].mean()) if ta.any() else None}
    M = len(pairs)
    res['cover'] = {
        'bonferroni_all': float((np.abs(err) <= stats.t.isf(ALPHA / (2 * M), df)).all(0).mean()),
        'bonferroni_ctl': float((np.abs(err[ctl]) <= stats.t.isf(ALPHA / (2 * (k - 1)), df[ctl])).all(0).mean()),
        'games_howell_all': float((np.abs(err) * np.sqrt(2) <= qcrit(k, df)).all(0).mean()),
        'unadjusted_all': float((np.abs(err) <= stats.t.isf(ALPHA / 2, df)).all(0).mean())}
    return res

def part1():
    out = []
    for k in (3, 4, 5, 6):
        for nn in ('n3', 'n4', 'n5', 'n6', 'n10', 'u'):
            for sn in (('eq', 'inc', 'dec') if nn == 'u' else ('eq', 'inc')):
                ns, sds = n_pattern(nn, k), sd_pattern(sn, k)
                null = pairwise(ns, sds, np.zeros(k), R1)
                delta = 4 * np.sqrt(sds[0] ** 2 / ns[0] + sds[-1] ** 2 / ns[-1])  # last group shifted, 4 SE from control
                mus = np.zeros(k); mus[-1] = delta
                alt = pairwise(ns, sds, mus, R1)
                out.append({'k': k, 'n': nn, 'sd': sn, 'null': null, 'alt': alt})
    return out

def welch_f(m, v, ns):
    ns = np.asarray(ns)[:, None]; k = len(ns); w = ns / v; W = w.sum(0); mt = (w * m).sum(0) / W
    A = (w * (m - mt) ** 2).sum(0) / (k - 1); h = ((1 - w / W) ** 2 / (ns - 1)).sum(0)
    F = A / (1 + 2 * (k - 2) / (k * k - 1) * h); return F, k - 1, (k * k - 1) / (3 * h)

def ncp_root(F, d1, d2, target):  # lambda with ncf cdf(F) = target; 0 when the central cdf is already below it
    lo = np.zeros_like(F); hi = np.full_like(F, 5000.0)
    zero = special.ncfdtr(d1, d2, 0.0, F) < target
    for _ in range(60):
        mid = (lo + hi) / 2; above = special.ncfdtr(d1, d2, mid, F) > target
        lo = np.where(above, mid, lo); hi = np.where(above, hi, mid)
    return np.where(zero, 0.0, (lo + hi) / 2)

def part2():
    out = []
    for k in (3, 5):
        for nn in ('n3', 'n5', 'n10', 'u'):
            for sn in (('eq', 'inc', 'dec') if nn == 'u' else ('eq', 'inc')):
                for target in (0.3, 0.6):
                    ns, sds = n_pattern(nn, k), sd_pattern(sn, k); N = ns.sum()
                    base = np.linspace(-1, 1, k); se2 = (sds ** 2).mean()
                    c = np.sqrt(target / (1 - target) * se2 / base.var())  # equal-weight eta squared = target
                    mus = base * c
                    truth = {'equal_weight': target}
                    mw = (ns * mus).sum() / N; sm = (ns * (mus - mw) ** 2).sum() / N; sw = (ns * sds ** 2).sum() / N
                    truth['n_weight'] = float(sm / (sm + sw))
                    w = ns / sds ** 2; mt = (w * mus).sum() / w.sum(); lam = (w * (mus - mt) ** 2).sum()
                    truth['precision_weight'] = float(lam / (lam + N))
                    m, v = draw(ns, sds, mus, R2); F, d1, d2 = welch_f(m, v, ns)
                    lo = ncp_root(F, d1, d2, 1 - ALPHA / 2); hi = ncp_root(F, d1, d2, ALPHA / 2)
                    elo, ehi = lo / (lo + N), hi / (hi + N)
                    om = np.clip(d1 * (F - 1) / (d1 * (F - 1) + N), 0, None)
                    out.append({'k': k, 'n': nn, 'sd': sn, 'truth': truth,
                                'coverage': {t: float(((elo <= val) & (val <= ehi)).mean()) for t, val in truth.items()},
                                'median_width': float(np.median(ehi - elo)), 'lower_is_zero': float((elo == 0).mean()),
                                'omega_median': float(np.median(om)), 'omega_zero': float((om == 0).mean())})
    return out

if __name__ == '__main__':
    check = {f'k{k}_df{d}': [float(qcrit(k, d)), float(stats.studentized_range.ppf(0.95, k, d))] for k in (3, 6) for d in (2.3, 4.7, 11.2, 60.0)}
    res = {'seed': SEED, 'reps_part1': R1, 'reps_part2': R2, 'qcrit_check': check, 'part1': part1(), 'part2': part2()}
    json.dump(res, open(__file__.replace('sim_welch_pairwise.py', 'sim-welch-pairwise.json'), 'w'), indent=0)
    print('done')
