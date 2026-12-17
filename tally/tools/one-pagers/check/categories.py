# Independent check of the catslope and clusteredcat one-page sheets (job survival extras, 5 Dec 2026): statsmodels 0.15.0 Logit and a CR2 written
# out here (logit_cr2: Pustejovsky and Tipton 2018 on the whitened working model, Satterthwaite df), calibrated first on the R (nnet,
# clubSandwich) references the engine is tested against: refs-catslope.json three-groups-binary and refs-clusteredcat-between.json
# two-groups-binary. With two categories the multinomial model is the logistic model. Rows are read from the same CSV the sheet was built
# from (source/web/one-pagers/<id>.json stores its SHA-256; the spec in tools/one-pagers/specs.mjs makes it), passed in by check-categories.mjs.
# Run from tally/: node tools/one-pagers/check/categories.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import json, os, sys
import numpy as np, statsmodels.api as sm
from scipy import stats
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'); RT = os.path.join(T, 'engine', 'results', 'test'); OUT = os.path.join(T, 'source', 'web', 'one-pagers')
bad = []
def near(what, got, want, tol):
    ok = abs(got - want) <= tol * max(1, abs(want)); print(('ok  ' if ok else 'BAD ') + f'{what}: python {got:.10g}, other {want:.10g}')
    if not ok: bad.append(what)
def msqrt_inv(A):
    A=(A+A.T)/2; l,V=np.linalg.eigh(A); return (V*(1/np.sqrt(l)))@V.T
def logit_cr2(y, X, cl):
    """Logistic fit, then CR2 on the whitened working model (Pustejovsky and Tipton 2018, as clubSandwich treats a glm): Xw = W^(1/2) X,
    ew = (y - mu) / W^(1/2), bread M = (Xw'Xw)^-1, A_g = (I - Xw_g M Xw_g')^(-1/2), V = M sum_g Xw_g' A_g ew_g ew_g' A_g Xw_g M; Satterthwaite
    df of c'b with working covariance I: u_g = (I - H)[:, g] A_g Xw_g M c, df = (sum_g |u_g|^2)^2 / sum_gh (u_g . u_h)^2."""
    f = sm.Logit(y, X).fit(disp=0, tol=1e-12, maxiter=200); b = f.params; mu = 1/(1+np.exp(-X@b)); w = mu*(1-mu)
    Xw = X*np.sqrt(w)[:,None]; ew = (y-mu)/np.sqrt(w); M = np.linalg.inv(Xw.T@Xw); H = Xw@M@Xw.T; n,p = X.shape
    G = sorted(set(cl)); idx = [np.array([i for i,c in enumerate(cl) if c==g]) for g in G]
    A = [msqrt_inv(np.eye(len(ix)) - H[np.ix_(ix,ix)]) for ix in idx]
    meat = sum(np.outer(Xw[ix].T@a@ew[ix], Xw[ix].T@a@ew[ix]) for ix,a in zip(idx,A)); V = M@meat@M
    IH = np.eye(n)-H; df=[]
    for j in range(p):
        c=np.zeros(p); c[j]=1; U=np.column_stack([IH[:,ix]@(a@(Xw[ix]@(M@c))) for ix,a in zip(idx,A)]); C=U.T@U
        df.append(np.trace(C)**2/np.sum(C*C))
    return b, V, np.array(df)

def design(g, groups, t=None):
    D = [np.array([1.0 if v == G else 0.0 for v in g]) for G in groups[1:]]
    return np.column_stack([np.ones(len(g))] + D + ([t] + [x * t for x in D] if t is not None else [])), len(D)
def holm(ps):
    o = sorted((p, i) for i, p in enumerate(ps)); out = [0] * len(ps); run = 0
    for k, (p, i) in enumerate(o): run = max(run, min(1, (len(ps) - k) * p)); out[i] = run
    return out
# ---- calibration on the R references ----
c = [x for x in json.load(open(os.path.join(RT, 'refs-catslope.json')))['cases'] if x['id'] == 'three-groups-binary'][0]; d = c['data']
X, k = design(d['g'], c['groups'], np.array(d['t'], float)); b, V, df = logit_cr2(np.array([1.0 if v == c['levels'][1] else 0.0 for v in d['y']]), X, d['id'])
for i in range(k): near(f'calibration catslope se {i + 1}', np.sqrt(V[-k + i, -k + i]), c['seCr2'][0][i], 1e-7); near(f'calibration catslope df {i + 1}', df[-k + i], c['df'][0][i], 1e-7)
c = [x for x in json.load(open(os.path.join(RT, 'refs-clusteredcat-between.json')))['cases'] if x['id'] == 'two-groups-binary'][0]; d = c['data']
X, k = design(d['g'], c['groups']); b, V, df = logit_cr2(np.array([1.0 if v == c['levels'][1] else 0.0 for v in d['y']]), X, [str(h) for h in d['holder']])
near('calibration clusteredcat coefficient', b[1], c['coef'][0][0], 1e-7); near('calibration clusteredcat se', np.sqrt(V[1, 1]), c['seCr2'][0][0], 1e-7); near('calibration clusteredcat df', df[1], c['df'][0][0], 1e-7)
# ---- the sheets: rows as JSON on stdin { id: { csv rows } } ----
rows = json.load(sys.stdin)
for sid, P in rows.items():
    R, e = P['rows'], P['engine']; words = json.load(open(os.path.join(OUT, sid + '.json')))['result']['words']
    groups = e['groups']; lv = e['levels']; y = np.array([1.0 if r['y'] == lv[1] else 0.0 for r in R])
    X, k = design([r['g'] for r in R], groups, np.array([float(r['t']) for r in R]) if sid == 'catslope' else None)
    b, V, df = logit_cr2(y, X, [r['u'] for r in R]); cols = list(range(X.shape[1] - k, X.shape[1]))
    ts = [b[j] / np.sqrt(V[j, j]) for j in cols]; ps = [2 * stats.t.sf(abs(tv), df[j]) for tv, j in zip(ts, cols)]; ph = holm(ps)
    for i, j in enumerate(cols):
        con = e['contrasts'][i]; q = stats.t.ppf(0.975, df[j]); lo, hi = np.exp(b[j] - q * np.sqrt(V[j, j])), np.exp(b[j] + q * np.sqrt(V[j, j]))
        near(f'{sid} ratio {con["of"][0]}', np.exp(b[j]), con['estimate'], 1e-6); near(f'{sid} df {con["of"][0]}', df[j], con['df'], 1e-6)
        near(f'{sid} lower {con["of"][0]}', lo, con['ci'][0], 1e-6); near(f'{sid} upper {con["of"][0]}', hi, con['ci'][1], 1e-6); near(f'{sid} P {con["of"][0]}', ps[i], con['p'], 1e-6)
        if len(cols) > 1: near(f'{sid} Holm P {con["of"][0]}', ph[i], con['pHolm'], 1e-6)
        txt = f'{lv[1]} {np.exp(b[j]):.2f} (95% CI {lo:.2f} to {hi:.2f}; P = '
        print(('ok  ' if txt in words else 'BAD ') + 'words hold ' + txt); bad.extend([] if txt in words else [sid + ' words'])
    near(f'{sid} main P (smallest Holm)', min(ph), e['p'], 1e-6)
    # the table: per group, the rows, the units and each category's count (%), as the sheet shows them
    shown = json.load(open(os.path.join(OUT, sid + '.json')))['result']['rows']
    for gname, srow in zip(groups, shown):
        G = [r for r in R if r['g'] == gname]; n = len(G); cnt = [sum(1 for r in G if r['y'] == l) for l in lv]
        want = [gname, str(n), str(len(set(r['u'] for r in G)))] + [f'{k} ({100 * k / n:.0f})' for k in cnt]
        ok = srow == want; print(('ok  ' if ok else 'BAD ') + f'{sid} table row {gname}: {srow}'); bad.extend([] if ok else [sid + ' table ' + gname])
print('FAILED: ' + ', '.join(bad) if bad else 'all equal'); sys.exit(1 if bad else 0)
