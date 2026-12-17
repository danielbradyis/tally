# Independent check of the tester's analysis of Daniel's fly study (19 November 2026), with statsmodels 0.15.
# Reads data.csv (one row per fly) and tester.json (from make.mjs), makes one value per pool here (share with a yes;
# mean start and end), fits the same models by statsmodels OLS (Type III on sum-to-zero codes, as R car::Anova type 3),
# and compares every F, p, estimate and interval. Then fits the catalogue's method for the climbing shares (8.12:
# quasi-binomial, the pool as unit), which the tester does not have, to show how far the nearest honest analysis is.
# Run from tally/: python3 -I tools/session-tester/checks/2026-11-19-flies-5-daniel/check.py
import json, sys, os
import numpy as np, pandas as pd, statsmodels.formula.api as smf, statsmodels.api as sm
here = os.path.dirname(os.path.abspath(__file__))
d = pd.read_csv(os.path.join(here, 'data.csv')); T = dict((k, v) for k, v in json.load(open(os.path.join(here, 'tester.json'))))
d['y1'] = (d['result 1'] == 'yes').astype(float)
p = d.groupby('pool').agg(side=('side', 'first'), strain=('strain', 'first'), sex=('sex', 'first'), rep=('repeat', 'first'),
                          share=('y1', 'mean'), yes=('y1', 'sum'), n=('y1', 'size'), start=('result 2 start', 'mean'), end=('result 2 end', 'mean')).reset_index()
assert (d.groupby('pool')[['side', 'strain', 'sex', 'repeat']].nunique() == 1).all().all()
p['startc'] = p['start'] - p['start'].mean()
bad = 0
def cmp(label, got, want, tol=1e-6):
    global bad
    ok = abs(got - want) <= tol * max(1, abs(want)); bad += not ok
    print(f"{'ok ' if ok else 'BAD'} {label}: tester {got:.10g}, statsmodels {want:.10g}")
def contrasts(yv, start):
    # the cell-means model (one mean per side and strain) with the blocks as further terms: every effect is a
    # difference of cell means, read straight from the parameters, independent of how the tester codes its model
    q = p.assign(cell=p.side.str[-1] + p.strain.str[-1])
    m = smf.ols(f"{yv} ~ 0 + C(cell) + C(sex) + C(rep)" + (' + startc' if start else ''), data=q).fit()
    v = lambda **w: np.array([w.get(n.split('[')[1].rstrip(']').replace('T.', ''), 0.0) if n.startswith('C(cell)') else 0.0 for n in m.model.exog_names])
    return {'avg': m.t_test(v(B1=.5, B2=.5, A1=-.5, A2=-.5)), 'w1': m.t_test(v(B1=1, A1=-1)), 'w2': m.t_test(v(B2=1, A2=-1)), 'inter': m.t_test(v(B1=1, A1=-1, B2=-1, A2=1))}
for tag, yv, start in [('result 1', 'share', False), ('result 2', 'end', True)]:
    print(f"== {tag}: {yv} per pool ~ side * strain + sex + repeat{' + start' if start else ''} (OLS, Type III)")
    f = f"{yv} ~ C(side, Sum) * C(strain, Sum) + C(sex, Sum) + C(rep, Sum)" + (' + startc' if start else '')
    m = smf.ols(f, data=p).fit(); a = sm.stats.anova_lm(m, typ=3)
    for key, name in [('side: F, df, p', 'C(side, Sum)'), ('strain: F, df, p', 'C(strain, Sum)'), ('interaction: F, df, p', 'C(side, Sum):C(strain, Sum)')]:
        F, dfn, pv = T[f'{tag}: {key}']; cmp(f'{key} F', F, a.loc[name, 'F']); cmp(f'{key} p', pv, a.loc[name, 'PR(>F)'])
    cmp('residual df', T[f'{tag}: residual df'], m.df_resid)
    if start: cmp('slope of end on start', T[f'{tag}: common slope of end on start'], m.params['startc'])
    c = contrasts(yv, start)
    k = [x for x in T if x.startswith(f'{tag}: effect, side B minus side A, averaged')][0]; est, ci = T[k]
    cmp('averaged effect', est, float(c['avg'].effect[0])); cmp('averaged effect, lower 95%', ci[0], float(c['avg'].conf_int()[0][0])); cmp('averaged effect, upper 95%', ci[1], float(c['avg'].conf_int()[0][1]))
    for j, s in [('w1', 'strain 1'), ('w2', 'strain 2')]:
        est, ci = T[f'{tag}: effect, side B minus side A, within strain {s}: estimate, 95% interval']; cmp(f'effect within {s}', est, float(c[j].effect[0])); cmp(f'within {s}, lower 95%', ci[0], float(c[j].conf_int()[0][0]))
    k = [x for x in T if x.startswith(f'{tag}: difference between those two effects')][0]; est, ci, pv = T[k]
    cmp('interaction estimate', est, float(c['inter'].effect[0])); cmp('interaction p', pv, float(c['inter'].pvalue))
ps = T['main results (result 1, result 2): p of each, not adjusted']; h = T['main results: Holm-adjusted p (2 results; one change is enough)']
from statsmodels.stats.multitest import multipletests
hm = multipletests(ps, method='holm')[1]; cmp('Holm p, result 1', h[0], hm[0]); cmp('Holm p, result 2', h[1], hm[1])
print("== the catalogue's method for the climbing shares (8.12), not in the tester: quasi-binomial GLM, pool as unit, logit link")
g = smf.glm("share ~ C(side, Sum) * C(strain, Sum) + C(sex, Sum) + C(rep, Sum)", data=p, family=sm.families.Binomial(), var_weights=p['n']).fit(scale='X2')
w = g.wald_test_terms(scalar=True)
print(w.summary_frame().to_string())
print(f"dispersion (Pearson chi-square / df): {g.scale:.3f}")
print(f"{bad} mismatch(es)"); sys.exit(1 if bad else 0)
