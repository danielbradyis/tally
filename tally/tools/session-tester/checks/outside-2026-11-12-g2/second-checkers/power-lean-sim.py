"""Independent power simulation for the four Tally prompts (second-welch).
Main reading, plus variants selected by keyword arguments."""
import numpy as np
from scipy import stats

def welch_p(a, b):
    na, nb = a.shape[1], b.shape[1]
    ma, mb = a.mean(1), b.mean(1)
    va, vb = a.var(1, ddof=1), b.var(1, ddof=1)
    se2 = va/na + vb/nb
    t = (mb-ma)/np.sqrt(se2)
    df = se2**2/((va/na)**2/(na-1) + (vb/nb)**2/(nb-1))
    return 2*stats.t.sf(np.abs(t), df)

def student_p(a, b):
    na, nb = a.shape[1], b.shape[1]
    ma, mb = a.mean(1), b.mean(1)
    sp = ((na-1)*a.var(1, ddof=1)+(nb-1)*b.var(1, ddof=1))/(na+nb-2)
    t = (mb-ma)/np.sqrt(sp*(1/na+1/nb))
    return 2*stats.t.sf(np.abs(t), na+nb-2)

def sex_design(R, k, m, delta, sd, h_share, sex_share, rng, *, round2=True,
               sexmode="alternate", holder_value="sexbalanced", test="welch",
               split="sex_first", sex_mode_effect="fixed"):
    """k holders per side, m subjects per holder."""
    tot = sd**2
    if split == "sex_first":
        vsex = sex_share*tot; rest = tot - vsex
        vh = h_share*rest; ve = rest - vh
    elif split == "parallel":   # shares both of the total
        vsex = sex_share*tot; vh = h_share*tot; ve = tot - vsex - vh
    elif split == "holder_first":
        vh = h_share*tot; rest = tot - vh
        vsex = sex_share*rest; ve = rest - vsex
    d = 2*np.sqrt(vsex)   # male minus female
    n = 2*k*m
    # sex vector in making order
    idx = np.arange(n)
    if sexmode == "alternate":
        male = (idx % 2 == 1)
    elif sexmode == "random":
        male = None
    out = []
    groups = []
    for side in range(2):
        vals = np.empty((R, k))
        for j in range(k):
            g = side*k + j
            sl = idx[g*m:(g+1)*m]
            h = rng.normal(0, np.sqrt(vh), (R, 1))
            e = rng.normal(0, np.sqrt(ve), (R, m))
            if male is None:
                mm = rng.random((R, m)) < 0.5
            else:
                mm = np.broadcast_to(male[sl], (R, m))
            y = 25 + side*delta + h + e + np.where(mm, d/2, -d/2)
            if round2:
                y = np.round(y, 2)
            if holder_value == "plain":
                v = y.mean(1)
            else:
                nm = mm.sum(1); nf = m - nm
                sm = np.where(mm, y, 0).sum(1); sf = np.where(mm, 0, y).sum(1)
                with np.errstate(invalid="ignore", divide="ignore"):
                    v = np.where((nm > 0) & (nf > 0), (sm/np.maximum(nm,1) + sf/np.maximum(nf,1))/2, y.mean(1))
            vals[:, j] = v
        out.append(vals)
    p = welch_p(*out) if test == "welch" else student_p(*out)
    return np.mean(p < 0.05)

def mice(R, k, m, delta, sd, h_share, rho, rng, *, round2=True, holder="shared",
         rho_scope="within"):
    """Cage-mean ANCOVA, end on start + side, df = 2k-3.
    holder: 'shared' one cage effect for start and end; 'indep' separate cage
    effects; 'corr' cage effects correlated rho.
    rho_scope: 'within' correlation rho applies to within-cage part;
    'total' total correlation of start and end is rho."""
    tot = sd**2; vh = h_share*tot; ve = tot - vh
    S = np.empty((R, 2*k)); E = np.empty((R, 2*k))
    for g in range(2*k):
        side = g // k
        h1 = rng.normal(0, 1, (R, 1))
        if holder == "shared":
            h2 = h1
        elif holder == "indep":
            h2 = rng.normal(0, 1, (R, 1))
        else:
            h2 = rho*h1 + np.sqrt(1-rho**2)*rng.normal(0, 1, (R, 1))
        if rho_scope == "within":
            r_e = rho
        else:  # total corr rho: c_h*vh + r_e*ve = rho*tot
            ch = 1.0 if holder == "shared" else (0.0 if holder == "indep" else rho)
            r_e = (rho*tot - ch*vh)/ve
        z1 = rng.normal(0, 1, (R, m)); z2 = r_e*z1 + np.sqrt(1-r_e**2)*rng.normal(0, 1, (R, m))
        s = 25 + np.sqrt(vh)*h1 + np.sqrt(ve)*z1
        e = 25 + side*delta + np.sqrt(vh)*h2 + np.sqrt(ve)*z2
        if round2:
            s = np.round(s, 2); e = np.round(e, 2)
        S[:, g] = s.mean(1); E[:, g] = e.mean(1)
    grp = np.r_[np.zeros(k), np.ones(k)]
    # OLS E = b0 + b1*grp + b2*S, vectorised
    X = np.stack([np.ones((R, 2*k)), np.broadcast_to(grp, (R, 2*k)), S], axis=2)
    XtX = np.einsum('rni,rnj->rij', X, X); Xty = np.einsum('rni,rn->ri', X, E)
    beta = np.linalg.solve(XtX, Xty[..., None])[..., 0]
    res = E - np.einsum('rni,ri->rn', X, beta)
    df = 2*k - 3
    s2 = (res**2).sum(1)/df
    cov = np.linalg.inv(XtX)
    se = np.sqrt(s2*cov[:, 1, 1])
    t = beta[:, 1]/se
    p = 2*stats.t.sf(np.abs(t), df)
    return np.mean(p < 0.05)

def run(fn, R, chunk=50000, seed=1, **kw):
    rng = np.random.default_rng(seed)
    acc = 0.0; done = 0
    while done < R:
        c = min(chunk, R-done)
        acc += fn(c, rng=rng, **kw)*c; done += c
    return acc/R
