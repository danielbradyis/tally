# References for tests/dead-paths-3b.test.mjs (job dead-paths-3b, 6 Dec 2026). R is not installed in the build environment, so the
# references are statsmodels and SciPy, with the design columns built here in the coding R uses with
# options(contrasts = c("contr.sum", "contr.poly")).
# E4: glm(y ~ Group * Sex + Genotype, binomial): the likelihood-ratio test of the interaction (Type III, sum-to-zero coding) and the odds
# ratio of Drug against Control averaged over sex (treatment coding for Group, sum coding for Sex and Genotype), its likelihood-ratio P and
# its profile-likelihood 95% interval.
# Run: python3 tests/dead-paths-3b-refs.py > tests/dead-paths-3b-refs.json     MIT License, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np
import statsmodels.api as sm
from scipy import stats, optimize

out = {}

# ---- E4: the same counts as E4B in tests/dead-paths-3b.test.mjs: yes out of 10 in each Group x Sex x Genotype ----
YES = {('Control', 'Female', 'G1'): 3, ('Control', 'Female', 'G2'): 5, ('Control', 'Male', 'G1'): 2, ('Control', 'Male', 'G2'): 4,
       ('Drug', 'Female', 'G1'): 6, ('Drug', 'Female', 'G2'): 8, ('Drug', 'Male', 'G1'): 5, ('Drug', 'Male', 'G2'): 8}
rows = []
for (g, s, b), k in YES.items():
    rows += [(g, s, b, 1)] * k + [(g, s, b, 0)] * (10 - k)
g = np.array([r[0] for r in rows]); s = np.array([r[1] for r in rows]); b = np.array([r[2] for r in rows]); y = np.array([r[3] for r in rows], float)
def sumc(v, levels): return (v == levels[0]).astype(float) - (v == levels[-1]).astype(float)
def trt(v, ref, lvl): return (v == lvl).astype(float)
A_s, B_s, K_s, A_t = sumc(g, ['Control', 'Drug']), sumc(s, ['Female', 'Male']), sumc(b, ['G1', 'G2']), trt(g, 'Control', 'Drug')
def fit(cols, offset=None):
    X = np.column_stack([np.ones(len(y))] + cols)
    return sm.GLM(y, X, family=sm.families.Binomial(), offset=offset).fit()
full = fit([A_s, B_s, A_s * B_s, K_s])
noint = fit([A_s, B_s, K_s])
lr_int = noint.deviance - full.deviance
noA = fit([B_s, A_s * B_s, K_s]); noB = fit([A_s, A_s * B_s, K_s])
# the odds ratio averaged over sex: Group in treatment coding, Sex in sum coding (the same maximum as `full`)
cols_t = [A_t, B_s, A_t * B_s, K_s]
ft = fit(cols_t)
beta = ft.params[1]
drop = fit([B_s, A_t * B_s, K_s])
lr_beta = drop.deviance - ft.deviance
crit = stats.chi2.ppf(0.95, 1)
def prof(bv):
    return fit([B_s, A_t * B_s, K_s], offset=bv * A_t).deviance - ft.deviance - crit
se = ft.bse[1]
lo = optimize.brentq(prof, beta - 6 * se, beta); hi = optimize.brentq(prof, beta, beta + 6 * se)
out['e4'] = {'interaction': {'lr': float(lr_int), 'p': float(stats.chi2.sf(lr_int, 1))},
             'group': {'lr': float(noA.deviance - full.deviance)}, 'sex': {'lr': float(noB.deviance - full.deviance)},
             'or': float(np.exp(beta)), 'p': float(stats.chi2.sf(lr_beta, 1)), 'ci': [float(np.exp(lo)), float(np.exp(hi))],
             'wald': [float(np.exp(beta - 1.959963984540054 * se)), float(np.exp(beta + 1.959963984540054 * se))]}

# ---- E7, N1, N2: two-way with a start value and/or things allowed for. The data are made here and written into the JSON, so the test reads
# the same numbers. Model: y ~ Group * Sex [+ Start] [+ blocks], every block a main effect; Type III F of the interaction in the sum-to-zero
# coding (R: options(contrasts = c("contr.sum", "contr.poly")); car::Anova(type = 3)); Drug minus Control averaged over the second factor
# with equal weights, blocks at equal weights and the start value at its mean (emmeans), t on the residual df; equal slopes: Group:Start
# and Sex:Start, each added last (F). ----
import statsmodels.formula.api as smf
import pandas as pd
from statsmodels.stats.anova import anova_lm

def make(n_per, blocks, start, seed, inter=0.3):
    rng = np.random.default_rng(seed)
    rows = []
    for g in ['Control', 'Drug']:
        for s2 in ['Female', 'Male']:
            for i in range(n_per):
                r = {'Group': g, 'Sex': s2}
                eff = (2.0 if g == 'Drug' else 0) + (1.0 if s2 == 'Male' else 0) + (inter if (g == 'Drug' and s2 == 'Male') else 0)
                for j, (name, lv) in enumerate(blocks):
                    r[name] = lv[(i // (j + 1)) % len(lv)]
                    eff += [0, 0.8, -0.5][lv.index(r[name])]
                x = round(float(rng.normal(20, 2)), 2)
                if start: r['Start (g)'] = x
                r['Mass (g)'] = round(float(10 + eff + (0.5 * (x - 20) if start else 0) + rng.normal(0, 0.7)), 2)
                rows.append(r)
    return pd.DataFrame(rows)

def q(c): return 'Q("%s")' % c
def analyse(df, blocks, start):
    bl = ''.join(' + C(%s, Sum)' % q(b) for b, _ in blocks)
    cov = ' + %s' % q('Start (g)') if start else ''
    f = 'Q("Mass (g)") ~ C(Group, Sum) * C(Sex, Sum)' + cov + bl
    m = smf.ols(f, df).fit()
    a3 = anova_lm(m, typ=3)
    it = a3.loc['C(Group, Sum):C(Sex, Sum)']
    # the averaged difference: predictions on the grid (Group x Sex x every block level), the start value at its mean
    import itertools
    grid = []
    levels = [['Control', 'Drug'], ['Female', 'Male']] + [lv for _, lv in blocks]
    for combo in itertools.product(*levels):
        r = {'Group': combo[0], 'Sex': combo[1]}
        for (b, _), v in zip(blocks, combo[2:]): r[b] = v
        if start: r['Start (g)'] = df['Start (g)'].mean()
        grid.append(r)
    G = pd.DataFrame(grid)
    # the design rows of the grid, from the fitted formula (patsy's DesignInfo, kept by statsmodels as model_spec)
    from patsy import build_design_matrices
    X = np.asarray(build_design_matrices([m.model.data.model_spec], G)[0])
    w = np.where(G['Group'] == 'Drug', 1.0, -1.0) / (len(G) / 2)
    L = w @ X
    est = float(L @ m.params.values); se = float(np.sqrt(L @ m.cov_params().values @ L)); df_r = m.df_resid
    t = est / se; tc = stats.t.ppf(0.975, df_r)
    out = {'interaction': {'F': float(it['F']), 'p': float(it['PR(>F)']), 'df': [int(it['df']), int(df_r)]},
           'diff': est, 'ci': [est - tc * se, est + tc * se], 't': t, 'p': float(2 * stats.t.sf(abs(t), df_r))}
    if start:
        for fac in ['Group', 'Sex']:
            big = smf.ols(f + ' + C(%s, Sum):%s' % (fac, q('Start (g)')), df).fit()
            c = anova_lm(m, big)
            out['slopes_' + fac] = {'F': float(c['F'][1]), 'p': float(c['Pr(>F)'][1])}
    out['data'] = {k: [v if isinstance(v, str) else float(v) for v in df[k]] for k in df.columns}
    return out

GEN = ('Genotype', ['G1', 'G2'])
out['e7'] = analyse(make(6, [], True, 7), [], True)
out['n1'] = analyse(make(6, [GEN], True, 8), [GEN], True)
d2 = make(6, [('Batch', ['B1', 'B2']), GEN], False, 9)
out['n2'] = analyse(d2, [('Batch', ['B1', 'B2']), GEN], False)

# ---- N3 (polish): an interaction that is present, with a block of three levels: the effect of Group within each sex (simple effects), at the
# mean start value, each block level weighted equally; t on the residual df, P unadjusted and Holm across the two ----
def simple(df, blocks):
    bl = ''.join(' + C(%s, Sum)' % q(b) for b, _ in blocks)
    f = 'Q("Mass (g)") ~ C(Group, Sum) * C(Sex, Sum) + %s' % q('Start (g)') + bl
    m = smf.ols(f, df).fit(); a3 = anova_lm(m, typ=3); it = a3.loc['C(Group, Sum):C(Sex, Sum)']
    import itertools
    from patsy import build_design_matrices
    rows = []
    for sx in ['Female', 'Male']:
        grid = []
        for combo in itertools.product(['Control', 'Drug'], *[lv for _, lv in blocks]):
            r = {'Group': combo[0], 'Sex': sx, 'Start (g)': df['Start (g)'].mean()}
            for (b, _), v in zip(blocks, combo[1:]): r[b] = v
            grid.append(r)
        G = pd.DataFrame(grid); X = np.asarray(build_design_matrices([m.model.data.model_spec], G)[0])
        L = (np.where(G['Group'] == 'Drug', 1.0, -1.0) / (len(G) / 2)) @ X
        est = float(L @ m.params.values); se = float(np.sqrt(L @ m.cov_params().values @ L)); tc = stats.t.ppf(0.975, m.df_resid)
        rows.append({'sex': sx, 'diff': est, 'ci': [est - tc * se, est + tc * se], 't': est / se, 'p': float(2 * stats.t.sf(abs(est / se), m.df_resid))})
    ps = [r['p'] for r in rows]; o = sorted(range(2), key=lambda i: ps[i]); run = 0
    for k, i in enumerate(o): run = max(run, min(1, (2 - k) * ps[i])); rows[i]['pHolm'] = run
    return {'interaction': {'F': float(it['F']), 'p': float(it['PR(>F)']), 'df': [int(it['df']), int(m.df_resid)]}, 'simple': rows,
            'data': {k: [v if isinstance(v, str) else float(v) for v in df[k]] for k in df.columns}}
GEN3 = ('Genotype', ['G1', 'G2', 'G3'])
out['n3'] = simple(make(6, [GEN3], True, 11, inter=3.0), [GEN3])

print(json.dumps(out, indent=1))
