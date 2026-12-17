# Independent check of the vialfrailty and coxinteraction one-page sheets (job survival extras, 5 Dec 2026): numpy, scipy and statsmodels
# 0.15.0 on the same rows as tools/one-pagers/specs.mjs, compared with the numbers stored in source/web/one-pagers/<id>.json.
# vialfrailty: the holder-level score t test written out here (martingale residuals of a Cox model with the line's log hazard ratio held
# fixed, Efron ties; the mean of each vial; Student's t between the lines on the vial means), the estimate where t = 0 and the limits where
# |t| = t(0.975, df). coxinteraction: statsmodels PHReg (Efron) coefficients for the ratio of hazard ratios and the two hazard ratios.
# Run from tally/: python3 tools/one-pagers/check/survival_extras.py   MIT License, Copyright (c) 2026 Daniel Brady.
import csv, json, os, sys
import numpy as np
from scipy import stats, optimize
from statsmodels.duration.hazard_regression import PHReg
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')
DS = os.path.join(T, 'test-samples', 'datasets'); OUT = os.path.join(T, 'source', 'web', 'one-pagers')
bad = []
def msqrt(A, f, tol=1e-12):
    A = (A + A.T) / 2; l, V = np.linalg.eigh(A); keep = l > tol * np.max(np.abs(l))
    g = np.where(keep, f(np.maximum(l, 1e-300)), 0.0); return (V * g) @ V.T
def cox_cr2(t, d, X, cl, ties='efron', beta=None):
    """Bias-reduced (CR2) robust variance of a Cox fit on the cluster scores, with Bell-McCaffrey (Satterthwaite) df for each coefficient.
    Bell and McCaffrey (2002), Pustejovsky and Tipton (2018, JBES 36:672): V = cov sum_g B_g s_g s_g' B_g' cov, B_g = Om_g^(1/2) (Om_g^(+1/2)
    Sig_gg Om_g^(+1/2))^(-1/2) Om_g^(+1/2), Sig = (I - H) Phi (I - H)', H_gh = Om_g cov; Om_g the cluster's share of the information, Phi the
    working covariance of the cluster scores (the shares, less the multinomial covariance of which unit has the event at each step);
    df = (c'Vc)^2 expected over sum_gh Psi_gh^2 (the Satterthwaite approximation)."""
    n, p = X.shape
    if beta is None:
        f = PHReg(t, X, status=d, ties=ties).fit(); beta = f.params
    eta = X @ beta; r = np.exp(eta); G = sorted(set(cl)); gi = np.array([G.index(c) for c in cl]); nG = len(G)
    Om = np.zeros((nG, p, p)); Phi = np.zeros((nG * p, nG * p)); I = np.zeros((p, p)); score = np.zeros((n, p))
    for u in np.unique(t[d == 1]):
        R = np.where(t >= u)[0]; D = (t[R] == u) & (d[R] == 1); dd = int(D.sum())
        for k in range(dd):
            fk = k / dd if ties == 'efron' else 0.0
            wt = r[R] * (1 - fk * D); phi = wt.sum(); m = wt @ X[R] / phi; dx = X[R] - m
            ww = wt / phi; I += (dx * ww[:, None]).T @ dx
            score[R[D]] += dx[D] / dd; score[R] -= dx * ww[:, None]
            a = np.zeros((nG, p)); np.add.at(a, gi[R], dx * ww[:, None])
            np.add.at(Om, gi[R], np.einsum('i,ij,ik->ijk', ww, dx, dx))
            av = a.ravel(); Phi -= np.outer(av, av)
    for g in range(nG): Phi[g*p:(g+1)*p, g*p:(g+1)*p] += Om[g]
    cov = np.linalg.inv(I)
    H = np.zeros((nG * p, nG * p))
    for g in range(nG): H[g*p:(g+1)*p, :] = np.tile(Om[g] @ cov, (1, nG))
    IH = np.eye(nG * p) - H; Ss = IH @ Phi @ IH.T
    B = []
    for g in range(nG):
        s = slice(g*p, (g+1)*p); h = msqrt(Om[g], np.sqrt); hi = msqrt(Om[g], lambda l: 1/np.sqrt(l))
        B.append(h @ msqrt(hi @ Ss[s, s] @ hi, lambda l: 1/np.sqrt(l), 0) @ hi)
    sg = np.zeros((nG, p)); np.add.at(sg, gi, score)
    V = sum(np.outer(cov @ B[g] @ sg[g], cov @ B[g] @ sg[g]) for g in range(nG))
    df = []
    for a_ in range(p):
        c = np.zeros(p); c[a_] = 1; z = np.concatenate([c @ cov @ B[g] for g in range(nG)])
        M = Ss * np.outer(z, z); Psi = M.reshape(nG, p, nG, p).sum(axis=(1, 3)); W = np.trace(Psi)
        df.append(W ** 2 / np.sum(Psi * Psi.T))
    return beta, V, np.array(df)

def near(what, got, want, tol):
    ok = abs(got - want) <= tol * max(1, abs(want)); print(('ok  ' if ok else 'BAD ') + f'{what}: python {got:.10g}, sheet {want:.10g}')
    if not ok: bad.append(what)

def martingale(t, d, eta):
    r = np.exp(eta); H = np.zeros(len(t))
    for u in np.unique(t[d == 1]):
        R = t >= u; D = (t == u) & (d == 1); k = int(D.sum()); S = r[R].sum(); SD = r[D].sum()
        den = S - np.arange(k) / k * SD
        H[R & ~D] += r[R & ~D] * np.sum(1 / den); H[D] += r[D] * np.sum((1 - np.arange(k) / k) / den)
    return d - H
def holder_t(t, d, x, h, beta):
    m = martingale(t, d, beta * x); hs = sorted(set(h))
    mean = np.array([m[h == v].mean() for v in hs]); gx = np.array([x[h == v][0] for v in hs])
    a, b = mean[gx == 1], mean[gx == 0]; res = stats.ttest_ind(a, b, equal_var=True)
    return res.statistic, len(hs) - 2, res.pvalue

# ---- vialfrailty: Y lines 301 and 304, block 3 ----
rows = [l.replace('"', '').split() for l in open(os.path.join(DS, 'drosophila-y-lifespan.txt'))][1:]
rows = [r for r in rows if r[1] == '3' and r[0] in ('301', '304')]
t = np.array([float(r[3]) for r in rows]); d = np.ones(len(rows)); x = np.array([1.0 if r[0] == '304' else 0.0 for r in rows]); h = np.array([r[0] + '-' + r[2] for r in rows])
tv, df, p = holder_t(t, d, x, h, 0.0); q = stats.t.ppf(0.975, df)
est = optimize.brentq(lambda b: holder_t(t, d, x, h, b)[0], -3, 3)
lo = optimize.brentq(lambda b: holder_t(t, d, x, h, b)[0] - q, -3, est); hi = optimize.brentq(lambda b: holder_t(t, d, x, h, b)[0] + q, est, 3)
e = json.load(open(os.path.join(OUT, 'vialfrailty.json')))['result']['engine']
near('vialfrailty t', tv, e['test']['value'], 1e-8); near('vialfrailty df', df, e['test']['df'], 0); near('vialfrailty P', p, e['test']['p'], 1e-7)
near('vialfrailty hazard ratio', np.exp(est), e['effect']['estimate'], 1e-6); near('vialfrailty lower', np.exp(lo), e['effect']['ci'][0], 1e-6); near('vialfrailty upper', np.exp(hi), e['effect']['ci'][1], 1e-6)

# ---- coxinteraction: replicate 1, regime x sex ----
rows = [r for r in csv.DictReader(open(os.path.join(DS, 'drosophila-life-history-life50Long.csv'))) if r['replicate'] == '1' and int(r['Vial']) % 2 == 1]
t = np.array([float(r['day']) for r in rows]); d = np.array([1 if r['censor'] == '0' else 0 for r in rows])
def X_(ref_sex):
    s_ = np.array([0.0 if r['sex'] == ref_sex else 1.0 for r in rows]); a = np.array([1.0 if r['Line'] == 'S' else 0.0 for r in rows])
    return np.column_stack([s_, a, s_ * a])
cl = [f"{r['Line']}-{r['sex']}-{r['Vial']}" for r in rows]
e = json.load(open(os.path.join(OUT, 'coxinteraction.json')))['result']['engine']
# calibration: R reference coxA (Efron, 12 clusters, three coefficients)
c = json.load(open(os.path.join(T, 'engine', 'survival', 'test', 'fewcluster-r.json')))['coxA']; dd = c['data']
cb, cV, cdf = cox_cr2(np.array(dd['time'], float), np.array(dd['event'], float), np.column_stack([dd['x'][v] for v in ('x1', 'x2', 'x3')]), dd['cluster'])
for i in range(3):
    near(f'calibration coxA se {i + 1}', np.sqrt(cV[i, i]), c['se'][i], 1e-7); near(f'calibration coxA df {i + 1}', cdf[i], c['df'][i], 1e-7)
bf, Vf, dff = cox_cr2(t, d.astype(float), X_('fem'), cl); bm, Vm, dfm = cox_cr2(t, d.astype(float), X_('mal'), cl)
def tci(b, V, df, i): se = np.sqrt(V[i, i]); q = stats.t.ppf(0.975, df[i]); return b[i] / se, df[i], 2 * stats.t.sf(abs(b[i] / se), df[i]), np.exp(b[i] - q * se), np.exp(b[i] + q * se)
tv, df_, p_, lo, hi = tci(bf, Vf, dff, 2)
near('coxinteraction ratio of hazard ratios', np.exp(bf[2]), e['effect']['estimate'], 1e-6)
near('coxinteraction ratio lower', lo, e['effect']['ci'][0], 1e-6); near('coxinteraction ratio upper', hi, e['effect']['ci'][1], 1e-6)
near('coxinteraction t', tv, e['test']['value'], 1e-6); near('coxinteraction P', p_, e['test']['p'], 1e-7)
# the df, exactly: the rows are kept within the size where the engine computes the exact df (engine/survival/survival.mjs CENTRING_WORK_MAX;
# with all of replicate 1 it gives its documented approximation, 279.5 against the exact 278.3)
def df_beside(what, got, want): near(what, got, want, 1e-7)
df_beside('coxinteraction interaction df', df_, e['test']['df'])
words = json.load(open(os.path.join(OUT, 'coxinteraction.json')))['result']['words']
show = lambda v: f'{v:.2f}'
for what, txt in [('ratio of hazard ratios', f'ratio of hazard ratios {show(np.exp(bf[2]))} (95% CI {show(lo)} to {show(hi)}), t({df_:.1f})')]:
    print(('ok  ' if txt.split(', t(')[0] in words else 'BAD ') + 'words hold ' + txt.split(', t(')[0])
    if txt.split(', t(')[0] not in words: bad.append(what)
sf, sm = tci(bf, Vf, dff, 1), tci(bm, Vm, dfm, 1); holm = sorted([(sf[2], 0), (sm[2], 1)]); ph = [0, 0]; run = 0
for k, (pv, i) in enumerate(holm): run = max(run, min(1, (2 - k) * pv)); ph[i] = run
for i, (sx, lab) in enumerate([(sf, 'females'), (sm, 'males')]):
    f = e['follow']['effects'][i]
    near(f'coxinteraction hazard ratio in {lab}', np.exp((bf if i == 0 else bm)[1]), f['estimate'], 1e-6); near(f'coxinteraction Holm P in {lab}', ph[i], f['pHolm'], 1e-7)
    df_beside(f'coxinteraction df in {lab}', sx[1], f['df'])
    txt = f"in {'female' if i == 0 else 'male'} {show(np.exp((bf if i == 0 else bm)[1]))} (95% CI {show(sx[3])} to {show(sx[4])}; P = "
    print(('ok  ' if txt in words else 'BAD ') + 'words hold ' + txt + f'{ph[i]:.2g})'); bad.extend([] if txt in words else [lab])
print('FAILED: ' + ', '.join(bad) if bad else 'all equal'); sys.exit(1 if bad else 0)
