"""Independent power check of Tally P2 to P6 (prompt2.txt).
Vectorised NumPy simulation; rank-test p values computed several ways."""
import sys, itertools, math
import numpy as np
from scipy import stats

R = int(sys.argv[1]) if len(sys.argv) > 1 else 50000
rng = np.random.default_rng(20261112)
SD, MU, EFF = 5.0, 25.0, 6.0
SEXSH = 0.2
DSEX = 2 * math.sqrt(SEXSH) * SD          # 4.472: males above females
LEFT = SD**2 * (1 - SEXSH)                # 20

def midranks(x):
    # x: (R, N) -> mid-ranks along axis 1
    return np.apply_along_axis(stats.rankdata, 1, x) if x.shape[1] > 30 else stats.rankdata(x, axis=1)

def pvals(a, b):
    """a, b: (R, n) arrays. Returns dict of two-sided p arrays."""
    n1, n2 = a.shape[1], b.shape[1]
    N = n1 + n2
    x = np.concatenate([a, b], axis=1)
    rk = stats.rankdata(x, axis=1)
    W = rk[:, :n1].sum(1)                  # mid-rank sum of side A
    U = W - n1 * (n1 + 1) / 2
    mu = n1 * n2 / 2
    # tie term
    srt = np.sort(x, axis=1)
    tie = np.zeros(len(x))
    for r in range(len(x)):
        _, c = np.unique(srt[r], return_counts=True)
        tie[r] = (c**3 - c).sum()
    var = n1 * n2 / 12 * ((N + 1) - tie / (N * (N - 1)))
    d = np.abs(U - mu)
    with np.errstate(divide='ignore', invalid='ignore'):
        z_b = np.where(var > 0, d / np.sqrt(var), 0)
        z_c = np.where(var > 0, np.maximum(d - 0.5, 0) / np.sqrt(var), 0)
    out = {}
    out['b_normal_tie_nocc'] = 2 * stats.norm.sf(z_b)
    out['c_normal_tie_cc'] = np.minimum(2 * stats.norm.sf(z_c), 1)
    # (a) exact permutation of mid-rank sum, conditional on the ties
    W2 = np.rint(2 * rk).astype(np.int64)  # doubled mid-ranks are integers
    obs = W2[:, :n1].sum(1)
    E2 = n1 * (N + 1)                      # doubled expected sum
    pa_abs = np.empty(len(x)); pa_2min = np.empty(len(x))
    if math.comb(N, n1) <= 5000:
        comb = np.array(list(itertools.combinations(range(N), n1)))
        for r in range(len(x)):
            s = W2[r][comb].sum(1)
            pa_abs[r] = np.mean(np.abs(s - E2) >= abs(obs[r] - E2))
            lo = np.mean(s <= obs[r]); hi = np.mean(s >= obs[r])
            pa_2min[r] = min(1.0, 2 * min(lo, hi))
    else:
        # dynamic programme over doubled mid-ranks: counts of subsets of size n1 by sum
        tot = int(W2[0].sum())
        for r in range(len(x)):
            dp = np.zeros((n1 + 1, tot + 1)); dp[0, 0] = 1
            for v in W2[r]:
                dp[1:, v:] += dp[:-1, :tot + 1 - v].copy()
            dist = dp[n1]; sums = np.arange(tot + 1)
            dist = dist / dist.sum()
            pa_abs[r] = dist[np.abs(sums - E2) >= abs(obs[r] - E2)].sum()
            lo = dist[sums <= obs[r]].sum(); hi = dist[sums >= obs[r]].sum()
            pa_2min[r] = min(1.0, 2 * min(lo, hi))
    out['a_exact_perm_absdev'] = pa_abs
    out['a2_exact_perm_2xmin'] = pa_2min
    # (d1) exact no-ties U distribution, ties ignored (scipy method='exact')
    pex = stats.mannwhitneyu(a, b, axis=1, method='exact').pvalue
    out['d1_exact_U_ignoring_ties'] = pex
    hasties = tie > 0
    # (d2) SciPy default 'auto': exact if min n <= 8 and no ties, else asymptotic+cc
    if min(n1, n2) <= 8:
        out['d2_scipy_auto'] = np.where(hasties, out['c_normal_tie_cc'], pex)
    else:
        out['d2_scipy_auto'] = out['c_normal_tie_cc']
    # (d3) R wilcox.test default: exact if n < 50 and no ties, else normal+tie+cc
    out['d3_R_wilcox_default'] = np.where(hasties, out['c_normal_tie_cc'], pex)
    # reference: Welch and Student t on the same values
    out['ref_student_t'] = stats.ttest_ind(a, b, axis=1).pvalue
    out['share_with_ties'] = hasties.astype(float)
    return out

def make_people(nsite, per, icc, siteshare_of='left', order='consecutive', clip=True, eff=EFF):
    """Cluster design: nsite sites a side, per participants each. Returns site means (R, nsite) per side."""
    n = nsite * per
    sv = icc * (LEFT if siteshare_of == 'left' else SD**2)
    ev = LEFT - sv if siteshare_of == 'left' else SD**2 * (1 - SEXSH) - sv
    sides = []
    for s, shift in ((0, 0.0), (1, eff)):
        j = np.arange(n)
        male = (j + s * n) % 2 == 1          # alternate through all subjects, side A first
        if order == 'consecutive':
            site = j // per
        else:
            site = j % nsite
        u = rng.normal(0, math.sqrt(sv), (R, nsite))
        e = rng.normal(0, math.sqrt(ev), (R, n))
        y = MU - DSEX / 2 + DSEX * male + shift + u[:, site] + e
        y = np.rint(y)
        if clip:
            y = np.clip(y, 15, 35)
        means = np.stack([y[:, site == k].mean(1) for k in range(nsite)], axis=1)
        sides.append(means)
    return sides

def make_p6(icc_site, siteshare_of='left', clip=True):
    """Within-site randomisation: 12 a side, site level floor(j/2) mod 2 (s=1 since sexes alternate)."""
    n = 12
    sv = icc_site * (LEFT if siteshare_of == 'left' else SD**2)
    ev = LEFT - sv if siteshare_of == 'left' else 20 - sv
    u = rng.normal(0, math.sqrt(sv), (R, 2)) if sv > 0 else np.zeros((R, 2))
    sides = []
    for s, shift in ((0, 0.0), (1, EFF)):
        j = np.arange(n)
        male = (j + s * n) % 2 == 1
        lev = (j // 2) % 2
        e = rng.normal(0, math.sqrt(ev), (R, n))
        y = MU - DSEX / 2 + DSEX * male + shift + u[:, lev] + e
        y = np.rint(y)
        if clip:
            y = np.clip(y, 15, 35)
        sides.append(y)
    return sides

def summarise(label, tally, out):
    se_t = math.sqrt(tally * (1 - tally) / 1000)
    print(f"\n{label}  Tally {tally*100:.1f}%  (SE {se_t*100:.2f} pp)")
    for k, p in out.items():
        if k == 'share_with_ties':
            print(f"   share of runs with tied values: {p.mean()*100:.1f}%"); continue
        pw = np.mean(p < 0.05)
        se = math.sqrt(pw * (1 - pw) / R)
        lim = 3 * math.sqrt(se_t**2 + se**2)
        ok = 'agrees' if abs(pw - tally) <= lim else 'DISAGREES'
        print(f"   {k:28s} {pw*100:6.2f}%  (SE {se*100:.2f})  diff {100*(pw-tally):+6.2f} pp  limit {lim*100:.2f}  {ok}")

if __name__ == '__main__':
    variant = sys.argv[2] if len(sys.argv) > 2 else 'main'
    kw = dict(siteshare_of='left', order='consecutive', clip=True)
    if variant == 'total':   kw['siteshare_of'] = 'total'
    if variant == 'inturn':  kw['order'] = 'inturn'
    if variant == 'noclip':  kw['clip'] = False
    print(f"Runs per figure: {R}; variant: {variant} {kw}")
    for lab, ns, per, icc, t in (('P2 4x3 icc .05', 4, 3, .05, .528), ('P3 6x2 icc .05', 6, 2, .05, .792),
                                 ('P4 4x3 icc .01', 4, 3, .01, .560), ('P5 4x3 icc .20', 4, 3, .20, .455)):
        a, b = make_people(ns, per, icc, **kw)
        summarise(lab, t, pvals(a, b))
    if variant in ('main', 'total', 'noclip'):
        a, b = make_p6(0.0, siteshare_of=kw['siteshare_of'], clip=kw['clip'])
        summarise('P6 within-site, no site effect', .771, pvals(a, b))
        a, b = make_p6(0.05, siteshare_of=kw['siteshare_of'], clip=kw['clip'])
        summarise('P6 within-site, site share .05', .771, pvals(a, b))
