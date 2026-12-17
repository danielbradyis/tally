# Independent references for build job F (conduct.js): reads test/fixtures/conduct-cases.json (the made-up datasets,
# with their losses, and Tally's results) and recomputes everything with SciPy and statsmodels, writing
# test/fixtures/conduct-refs.json. Written separately from conduct.js: its own row selection, its own class rule and
# search, the group-sequential boundaries by SciPy's bivariate normal, and the adjusted estimate by quad and brentq.
# Run from tally/: python3 -I tools/session-tester/test/make_conduct_refs.py
import json, math, pathlib
import numpy as np, scipy.stats as ss
from scipy import integrate, optimize
import statsmodels.formula.api as smf
import pandas as pd

here = pathlib.Path(__file__).resolve().parent
cases = json.loads((here / 'fixtures' / 'conduct-cases.json').read_text())['cases']
Z_SIDE = ss.norm.ppf(1 - 0.025 / 2)
spend = lambda t: 4 * ss.norm.sf(Z_SIDE / math.sqrt(t))

def bounds(t):
    c1 = ss.norm.isf(spend(t) / 2)
    r = math.sqrt(t); mv = ss.multivariate_normal(mean=[0, 0], cov=[[1, r], [r, 1]])
    def total(c2):
        inside = mv.cdf([c1, c2]) - mv.cdf([-c1, c2]) - mv.cdf([c1, -c2]) + mv.cdf([-c1, -c2])
        return 1 - inside - 0.05
    c2 = optimize.brentq(total, 1.5, 3.5, xtol=1e-10)
    return c1, c2

def g(theta, t, c1, z2):
    rt, s1 = math.sqrt(t), math.sqrt(1 - t)
    f = lambda z1: ss.norm.pdf(z1 - theta * rt) * ss.norm.sf((z2 - rt * z1 - theta * (1 - t)) / s1)
    return ss.norm.sf(c1 - theta * rt) + integrate.quad(f, -c1, c1, epsabs=1e-12)[0]

def mue(t, c1, z2, q):
    return optimize.brentq(lambda th: g(th, t, c1, z2) - q, z2 - 12, z2 + 12, xtol=1e-10)

def klass(lo, hi, D):
    ex = lo > 0 or hi < 0
    if not D > 0: return 'C0 difference' if ex else 'C0 inconclusive'
    if ex:
        a, b = sorted([abs(lo), abs(hi)])
        return 'C1' if a >= D else ('C3' if b < D else 'C2')
    return 'C5' if (lo > -D and hi < D) else 'C4'

def tipping(est, lo, hi, w, D, sg):
    # a fine scan, then bisection: the first delta at which the class changes
    c0 = klass(lo, hi, D); at = lambda d: klass(lo - sg * d * w, hi - sg * d * w, D)
    step, d = 0.001 * (abs(est) + abs(hi - lo) + D + 1) / w, 0.0
    while at(d) == c0: d += step
    a, b = d - step, d
    for _ in range(200):
        m = (a + b) / 2
        if at(m) == c0: a = m
        else: b = m
    return b

def frame(c):
    d = c['dataset']; return pd.DataFrame(d['rows'], columns=d['columns'])

def primary(c, df):
    test, sides = c['test'], c['sides']; r = {}
    if 'status' in df and 'time' not in df: df = df[df['status'] != 'lost']
    if test in ('welch', 'mannwhitney', 'fisher', 'kaplanmeier') and 'side' in df:
        if c.get('summary'):
            ys = [df[df.side == s].groupby('holder', sort=False)['value'].mean().to_numpy() for s in sides]
        elif test != 'kaplanmeier':
            ys = [df[df.side == s]['value'].to_numpy() for s in sides]
    if test == 'welch':
        t = ss.ttest_ind(ys[1].astype(float), ys[0].astype(float), equal_var=False); ci = t.confidence_interval(0.95)
        r.update(p=t.pvalue, est=ys[1].mean() - ys[0].mean(), ci=[ci.low, ci.high])
    elif test == 'pairedt':
        x, y = df[sides[1]].astype(float).to_numpy(), df[sides[0]].astype(float).to_numpy()
        t = ss.ttest_rel(x, y); ci = t.confidence_interval(0.95); r.update(p=t.pvalue, est=(x - y).mean(), ci=[ci.low, ci.high])
    elif test == 'xover':
        # job J: the crossover with the period as a term, statsmodels OLS y ~ subject + period + treatment
        rows = []
        for _, q in df.iterrows():
            for s in sides: rows.append({'id': q['id'], 'period': 1 if s == q['first'] else 2, 'treat': int(s == sides[1]), 'y': float(q[s])})
        m = smf.ols('y ~ C(id) + C(period) + treat', data=pd.DataFrame(rows)).fit(); ci = m.conf_int().loc['treat']
        r.update(p=m.pvalues['treat'], est=m.params['treat'], ci=[ci[0], ci[1]])
    elif test == 'xoverrank':
        pB, pA = xover_pd(df, sides)
        r['p'] = mw_relabel(pB, pA)
    elif test == 'ancova':
        m = smf.ols('end ~ C(side) + start', data=df.astype({'start': float, 'end': float})).fit()
        k = 'C(side)[T.%s]' % sides[1]; ci = m.conf_int().loc[k]; r.update(p=m.pvalues[k], est=m.params[k], ci=[ci[0], ci[1]])
    elif test == 'mannwhitney':
        r['p'] = ss.mannwhitneyu(ys[1].astype(float), ys[0].astype(float), use_continuity=True, method='asymptotic').pvalue
    elif test == 'fisher':
        r['p'] = ss.fisher_exact([[int((ys[1] == 'yes').sum()), int((ys[1] == 'no').sum())], [int((ys[0] == 'yes').sum()), int((ys[0] == 'no').sum())]]).pvalue
    return r

def xover_pd(df, sides):
    b, a = sides[1], sides[0]
    return (df[df['first'] == b][b].astype(float) - df[df['first'] == b][a].astype(float)).to_numpy(), (df[df['first'] == a][a].astype(float) - df[df['first'] == a][b].astype(float)).to_numpy()

def mw_relabel(x, y):
    # as test/make_refs.py: every relabelling while it is at most 200,000, else the normal approximation with continuity
    n1, n2 = len(x), len(y)
    if math.comb(n1 + n2, n1) <= 200000:
        mu = n1 * n2 / 2
        return ss.permutation_test((x, y), lambda a, b: abs(ss.mannwhitneyu(a, b).statistic - mu), permutation_type='independent', n_resamples=np.inf, alternative='greater').pvalue
    return ss.mannwhitneyu(x, y, use_continuity=True, method='asymptotic').pvalue

def wilcox_p(x, y):
    dd = np.asarray(x, float) - np.asarray(y, float); dd = dd[dd != 0]
    n = len(dd); ties = len(np.unique(np.abs(dd))) < n
    if ties and n <= 20:   # every sign flip of the midranks (the exact permutation distribution)
        r = ss.rankdata(np.abs(dd)); obs = np.sum(np.sign(dd) * r)
        signs = ((np.arange(2 ** n)[:, None] >> np.arange(n)) & 1) * 2 - 1
        return float(np.mean(np.abs(signs @ r) >= abs(obs) - 1e-9))
    exact = not ties and n <= 50
    return ss.wilcoxon(dd, method='exact' if exact else 'approx', correction=not exact).pvalue

def logrank_p(df, sides, events):
    gs = []
    for s in sides:
        a = df[df.side == s]; e = events(a)
        gs.append(ss.CensoredData(uncensored=a.time[e == 1].to_numpy(float), right=a.time[e == 0].to_numpy(float)))
    return ss.logrank(gs[1], gs[0]).pvalue

out = []
for c in cases:
    df, sides, r = frame(c), c['sides'], {'name': c['name']}
    lostmask = df['status'] == 'lost' if 'status' in df else pd.Series(False, index=df.index)
    if 'side' in df: r['lost'] = {s: int(((df.side == s) & lostmask).sum()) for s in sides}
    else: r['lost'] = int(lostmask.sum())
    r['primary'] = primary(c, df)
    rule = c['rule']
    if rule:
        # the look: the first half (rounded up) of the planned units on each side, in the order of the dataset
        if 'side' not in df: part = df.iloc[:math.ceil(len(df) / 2)]
        elif c.get('summary'):
            keep = []
            for s in sides:
                hs = list(dict.fromkeys(df[df.side == s]['holder'])); keep += hs[:math.ceil(len(hs) / 2)]
            part = df[df.holder.isin(keep)]
        else: part = pd.concat([df[df.side == s].iloc[:math.ceil((df.side == s).sum() / 2)] for s in sides]).sort_index()
        units = [len(df)] if 'side' not in df else [len(set(df[df.side == s]['holder'])) if c.get('summary') else int((df.side == s).sum()) for s in sides]
        look = [math.ceil(u / 2) for u in units]; t = sum(look) / sum(units)
        c1, c2 = bounds(t)
        pl, pe = primary(c, part)['p'], r['primary']['p']
        r['look'] = {'t': t, 'z': [c1, c2], 'p': [2 * ss.norm.sf(c1), 2 * ss.norm.sf(c2)], 'pLook': pl}
        if pl >= r['look']['p'][0]:
            e = r['primary']['est']; z2 = math.copysign(ss.norm.isf(pe / 2), e)
            r['look']['adjusted'] = [mue(t, c1, z2, q) * e / z2 for q in (0.5, 0.025, 0.975)]
    if c['test'] in ('welch', 'pairedt', 'ancova', 'xover') and lostmask.any():
        if c['test'] == 'xover': w = sum(((df['first'] == s) & lostmask).sum() / (df['first'] == s).sum() for s in sides) / 2
        elif 'side' not in df: w = r['lost'] / len(df)
        elif c.get('summary'):
            w = sum(np.mean([((df.side == s) & (df.holder == h) & lostmask).sum() / ((df.side == s) & (df.holder == h)).sum() for h in dict.fromkeys(df[df.side == s].holder)]) for s in sides)
        else: w = sum(r['lost'][s] / int((df.side == s).sum()) for s in sides)
        p = r['primary']; lo, hi = p['ci']; D = abs(c['smallest'] or 0); s0 = 1 if p['est'] >= 0 else -1
        ex = lo > 0 or hi < 0
        r['tip'] = {'w': w, 'class': klass(lo, hi, D), 'deltas': [tipping(p['est'], lo, hi, w, D, s0 * d) for d in ([1] if ex else [1, -1])]}
    if c['test'] == 'fisher':
        m = df[~lostmask]; cnt = lambda s, v: int(((m.side == s) & (m.value == v)).sum()); L = r['lost']
        t1 = [[cnt(sides[1], 'yes'), cnt(sides[1], 'no') + L[sides[1]]], [cnt(sides[0], 'yes') + L[sides[0]], cnt(sides[0], 'no')]]
        t2 = [[cnt(sides[1], 'yes') + L[sides[1]], cnt(sides[1], 'no')], [cnt(sides[0], 'yes'), cnt(sides[0], 'no') + L[sides[0]]]]
        r['fisher'] = [[t1, ss.fisher_exact(t1).pvalue], [t2, ss.fisher_exact(t2).pvalue]]
    if c['test'] == 'mannwhitney':
        m = df[~lostmask]; ys = [m[m.side == s]['value'].to_numpy(float) for s in sides]; lo, hi = min(map(min, ys)) - 1, max(map(max, ys)) + 1
        up = np.median(ys[1]) >= np.median(ys[0])
        a = np.concatenate([ys[0], [hi if up else lo] * r['lost'][sides[0]]]); b = np.concatenate([ys[1], [lo if up else hi] * r['lost'][sides[1]]])
        r['mw'] = ss.mannwhitneyu(b, a, use_continuity=True, method='asymptotic').pvalue
    if c['test'] == 'wilcoxon':
        m = df[~lostmask]; x, y = m[sides[1]].to_numpy(float), m[sides[0]].to_numpy(float); dd = x - y
        sg = 1 if np.median(dd) >= 0 else -1; big = np.abs(dd).max() + 1; k = r['lost']
        r['wilcoxon'] = wilcox_p(np.concatenate([x, [-sg * big] * k]), np.concatenate([y, [0] * k]))
    if c['test'] == 'xoverrank':
        m = df[~lostmask]; pB, pA = xover_pd(m, sides); s = 1 if np.median(pB) >= np.median(pA) else -1; big = np.abs(np.r_[pB, pA]).max() + 1
        lb, la = int(((df['first'] == sides[1]) & lostmask).sum()), int(((df['first'] == sides[0]) & lostmask).sum())
        r['mwx'] = ss.mannwhitneyu(np.r_[pB, [-s * big] * lb], np.r_[pA, [s * big] * la], use_continuity=True, method='asymptotic').pvalue if math.comb(len(pB) + lb + len(pA) + la, len(pB) + lb) > 200000 else mw_relabel(np.r_[pB, [-s * big] * lb], np.r_[pA, [s * big] * la])
    if c['test'] == 'kaplanmeier':
        r['primaryLogrank'] = logrank_p(df, sides, lambda a: a.event.to_numpy(int))
        r['logrank'] = logrank_p(df, sides, lambda a: np.where(a.status == 'lost', 1, a.event.to_numpy(int)))
    out.append(r)
# Power references. (1) The look rule with Welch's t test, n per side, the look at the first half: an independent NumPy
# simulation (200,000 studies), with no effect and with an effect d; also 0.05 at each look. (2) Losses: Welch's t test
# with 12 a side and 2 lost on each side is Welch's t test with 10 a side: statsmodels TTestIndPower.
from statsmodels.stats.power import TTestIndPower
rng = np.random.default_rng(20261112)
def seq_sim(n, d, runs=200000):
    c1, c2 = bounds(0.5); p1, p2 = 2 * ss.norm.sf(c1), 2 * ss.norm.sf(c2); h = math.ceil(n / 2)
    a = rng.normal(0, 1, (runs, n)); b = rng.normal(d, 1, (runs, n))
    pl = ss.ttest_ind(b[:, :h], a[:, :h], axis=1, equal_var=False).pvalue; pe = ss.ttest_ind(b, a, axis=1, equal_var=False).pvalue
    return {'n': n, 'd': d, 'rule': float(np.mean((pl < p1) | (pe < p2))), 'naive': float(np.mean((pl < 0.05) | (pe < 0.05))), 'stop': float(np.mean(pl < p1)), 'runs': runs}
power = {'seq': [seq_sim(10, 0), seq_sim(10, 1.3), seq_sim(16, 0), seq_sim(16, 1.0)],
         'lost': [{'n': 12, 'lost': 2, 'd': d, 'power': float(TTestIndPower().power(effect_size=d, nobs1=10, alpha=0.05, ratio=1))} for d in (1.0, 1.4)]}
(here / 'fixtures' / 'conduct-refs.json').write_text(json.dumps({'made_by': 'test/make_conduct_refs.py', 'scipy': __import__('scipy').__version__, 'statsmodels': __import__('statsmodels').__version__, 'cases': out, 'power': power}, indent=1, default=float))
print('wrote', len(out), 'references')
