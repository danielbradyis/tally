"""Independent reference numbers for the plan-novice field walks (job plan-novice, lane L6, 10 Dec 2026).
Rscript is not installed here, so every number comes from SciPy (noncentral t, F and chi-square) and closed formulas written out
below; none of it calls Tally. Planning values are the "Not sure" conventions of the job's START-PROMPT (d 0.5, dz 0.5, f 0.25, r 0.3,
f2 0.15, h 0.5, HR 0.5, rate ratio 1.5, ICC 0.2, interaction 0.5 SD, equivalence margin 0.5 SD, loss 10%), alpha 0.05, power 0.90 (the Plan default, plan P2).
Run: python3 walk-refs.py  -> writes walk-refs.json and walk-refs.txt beside it. MIT License, Copyright (c) 2026 Daniel Brady."""
import json, math, os
import numpy as np
from scipy import stats, optimize
A, PW, LOSS = 0.05, 0.90, 0.10
za, zb = stats.norm.ppf(1 - A / 2), stats.norm.ppf(PW)

def t_power(n, d, alpha=A, kind='two'):
    """exact power of a t test: n per group (two), n pairs or subjects (paired, one)."""
    df = 2 * (n - 1) if kind == 'two' else n - 1
    nc = d * math.sqrt(n / 2) if kind == 'two' else d * math.sqrt(n)
    c = stats.t.ppf(1 - alpha / 2, df)
    return 1 - stats.nct.cdf(c, df, nc) + stats.nct.cdf(-c, df, nc)

def first_n(f, lo=2, hi=5000):
    for n in range(lo, hi):
        if f(n) >= PW:
            return n
    raise RuntimeError('no n')

def final(n):  # loss allowance, rounded up per group
    return math.ceil(n / (1 - LOSS) - 1e-9)

W = {}
def put(id, per, total, final_per, unit, note, tol=0):
    W[id] = dict(perGroup=per, total=total, perGroupFinal=final_per, totalFinal=None, unit=unit, note=note, tol=tol)

# two groups, d 0.5 (exact noncentral t)
n = first_n(lambda n: t_power(n, 0.5)); put('groups', n, 2 * n, final(n), 'subjects', 'Welch/Student, d 0.5, exact noncentral t')
# paired dz 0.5; one group d 0.5
n = first_n(lambda n: t_power(n, 0.5, kind='one')); put('paired', n, n, final(n), 'pairs', 'paired t, dz 0.5')
put('one', n, n, final(n), 'subjects', 'one-sample t, d 0.5')
# holders: units are cages of m = 4, ICC 0.2: SD of cage means = sigma sqrt(DE/m), DE = 1 + (m-1) icc; exact t on cage means
m, icc = 4, 0.2; DE = 1 + (m - 1) * icc
dcl = 0.5 / math.sqrt(DE / m)
n = first_n(lambda n: t_power(n, dcl)); put('holders', n, 2 * n, final(n), 'holders', 'cages of 4, ICC 0.2, DE 1.6, d 0.5 on individuals, t on cage means')
# proportions: p1 0.5, Cohen h 0.5 -> p2 = sin^2(asin(sqrt(p1)) + h/2); Fleiss-Tytun-Ury continuity-corrected n per group
p1 = 0.5; p2 = math.sin(math.asin(math.sqrt(p1)) + 0.25) ** 2
pb = (p1 + p2) / 2
n0 = (za * math.sqrt(2 * pb * (1 - pb)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2
nftu = math.ceil(n0 / 4 * (1 + math.sqrt(1 + 4 / (n0 * abs(p1 - p2)))) ** 2)
put('proportions', nftu, 2 * nftu, final(nftu), 'subjects', 'p1 0.5, p2 %.4f (h 0.5), Fleiss-Tytun-Ury' % p2)
# survival, two groups: Schoenfeld events, HR 0.5. "Event share 0.5" is the comparison (control) group's share (QUESTIONS.md, 2026-12-10
# "survival defaults": Schoenfeld 1983; Freedman 1982; Collett ch. 10; Machin and others take the control share as the input); under
# proportional hazards the treated share is 1 - (1 - 0.5)^HR = 0.2929, and N = events / mean share (Schoenfeld 1983, eq. for n)
def shares(hrs, cd=0.5): return [1 - (1 - cd) ** h for h in hrs]
d_ex = 4 * (za + zb) ** 2 / math.log(0.5) ** 2; d_ev = math.ceil(d_ex - 1e-9); sh = shares([1, 0.5]); msh = sum(sh) / 2
per = math.ceil(d_ex / msh / 2 - 1e-9)
put('survival', per, 2 * per, final(per), 'subjects', 'Schoenfeld %d events (%.2f), HR 0.5, control event share 0.5, treated %.4f, mean %.4f' % (d_ev, d_ex, sh[1], msh))
W['survival']['events'] = d_ev
# correlation r 0.3 (Fisher z)
# exact power of the t test of r, from the exact density of r under rho (Hotelling 1953; Fisher 1915): the Fisher z formula gives 113 (112.68), the exact power
# reaches 0.90 at 112 (0.9008), which is the number G*Power's exact bivariate-normal option also gives
from scipy import integrate, special
def r_pdf(r, n, rho):
    return ((n - 2) * math.exp(special.gammaln(n - 1) - special.gammaln(n - 0.5)) * (1 - rho ** 2) ** ((n - 1) / 2) * (1 - r * r) ** ((n - 4) / 2)
            / math.sqrt(2 * math.pi) * (1 - rho * r) ** (-(n - 1.5)) * special.hyp2f1(.5, .5, n - .5, (1 + rho * r) / 2))
def cor_power(n, rho=0.3):
    tc = stats.t.ppf(1 - A / 2, n - 2); rc = tc / math.sqrt(tc * tc + n - 2)
    return integrate.quad(lambda r: r_pdf(r, n, rho), rc, 1)[0] + integrate.quad(lambda r: r_pdf(r, n, rho), -1, -rc)[0]
nc_ = first_n(cor_power, lo=10); put('correlation', nc_, nc_, final(nc_), 'subjects', 'exact power of the t test of r (density of r), r 0.3; Fisher z gives %d' % math.ceil(((za + zb) / math.atanh(0.3)) ** 2 + 3))
# Spearman rho 0.3: simulation of the test itself (scipy.stats.spearmanr's t form, two-sided 0.05), bivariate normal whose Pearson r gives
# Spearman rho 0.3 (r = 2 sin(pi rho / 6)), seed 20261210, 400000 runs per n (standard error of power 0.0006), smallest n with power >= 0.90.
# Replaces the Bonett-Wright formula (89): that formula ran 0.01 to 0.08 below simulated power (engine/power/NOTES.md lines 35-40).
import numpy as np
def spearman_power(n, rho_s, runs, rng, chunk=20000):
    r = 2 * math.sin(math.pi * rho_s / 6); c = math.sqrt(1 - r * r); tc = stats.t.ppf(0.975, n - 2); hit = 0
    for _ in range(runs // chunk):
        x = rng.standard_normal((chunk, n)); y = r * x + c * rng.standard_normal((chunk, n))
        rx = x.argsort(1).argsort(1).astype(float); ry = y.argsort(1).argsort(1).astype(float)
        rx -= rx.mean(1, keepdims=True); ry -= ry.mean(1, keepdims=True)
        rs = (rx * ry).sum(1) / np.sqrt((rx * rx).sum(1) * (ry * ry).sum(1))
        hit += (np.abs(rs * np.sqrt((n - 2) / (1 - rs * rs))) > tc).sum()
    return hit / runs
SIM_RUNS = 400000; rng = np.random.default_rng(20261210); sp_tab = {}
for n in range(104, 124):
    sp_tab[n] = spearman_power(n, 0.3, SIM_RUNS, rng)
ns_ = min(n for n, pw in sp_tab.items() if pw >= PW)
put('spearman', ns_, ns_, final(ns_), 'subjects', 'simulation of the Spearman test (alpha 0.05 two-sided, bivariate normal, rho_s 0.3, seed 20261210, %d runs, SE 0.0006); power by n: %s' % (SIM_RUNS, ', '.join('%d %.4f' % kv for kv in sp_tab.items())), tol=1)
# several groups (k = 3), f 0.25: noncentral F, lambda = f^2 N
def f_power(N, k, f, u=None, alpha=A):
    u = k - 1 if u is None else u; v = N - k
    c = stats.f.ppf(1 - alpha, u, v); return 1 - stats.ncf.cdf(c, u, v, f * f * N)
k = 3; N = first_n(lambda N: f_power(N, k, 0.25), lo=k + 2); per_f = math.ceil(N / k)
# L9 (QUESTIONS.md, "sizing 3+ groups when the analysis compares pairs"): the walk's plan compares every pair (Holm), so the reference is
# each of the m = 3 pairs as a two-sample t test at 0.05 / 3, d 0.5 (conservative; Holm's power is at least this). The overall F above is kept in the note.
m = k * (k - 1) // 2; per = first_n(lambda n: t_power(n, 0.5, alpha=A / m))
put('anova', per, per * k, final(per), 'subjects', 'k 3, every pair: two-sample t, d 0.5, alpha 0.05/%d each (overall F with f 0.25 would give %d per group, N %d)' % (m, per_f, N))
# many against one control: Dunnett (QUESTIONS.md, L7 follow-ups 4). 3 groups including the control (2 treatments, as the walk's plan names: control, lower and higher amount), equal n, d 0.5, two-sided 0.05.
# Critical value c: P(max_i |T_i| < c) = 0.95 for 2 comparisons sharing the control (correlation 0.5), df (k+1)(n-1), by numerical integration over
# the control mean and the pooled SD (checks against the Dunnett table: k 3, df 60 gives 2.41). Power of one comparison: noncentral t beyond +/- c.
from scipy import integrate
def dunnett_crit(k, df, alpha=A):
    zs = np.linspace(-8, 8, 801); wz = stats.norm.pdf(zs); dz = zs[1] - zs[0]
    def cover(c):
        def f(s_):
            h = math.sqrt(2) * c * s_
            return np.sum((stats.norm.cdf(h + zs) - stats.norm.cdf(-h + zs)) ** k * wz) * dz * stats.chi.pdf(s_ * math.sqrt(df), df) * math.sqrt(df)
        return integrate.quad(f, 0, 6, limit=200)[0]
    return optimize.brentq(lambda c: cover(c) - (1 - alpha), 1.5, 6)
def dun_power(n, k=2, d=0.5):
    df = (k + 1) * (n - 1); c = dunnett_crit(k, df); nc = d * math.sqrt(n / 2)
    return 1 - stats.nct.cdf(c, df, nc) + stats.nct.cdf(-c, df, nc)
n = first_n(dun_power, lo=30); put('many_vs_control', n, 3 * n, final(n), 'subjects', '2 treatments vs control, Dunnett (critical value %.4f at the answer), d 0.5, two-sided 0.05, per-comparison power (3 treatments would need %d)' % (dunnett_crit(2, 3 * (n - 1)), first_n(lambda m: dun_power(m, k=3), lo=30)))
# 2 x 2 factorial main effect f 0.25 (1 df), cells equal; N total
N = first_n(lambda N: f_power(N, 4, 0.25, u=1), lo=6); per = math.ceil(N / 4); put('factorial', per, 4 * per, final(per), 'subjects', '2 x 2, main effect f 0.25, 1 df, per cell')
# interaction: difference of differences 0.5 SD; contrast variance 4 sigma^2 / n per cell, df 4(n-1)
def int_power(n):
    df = 4 * (n - 1); nc = 0.5 / math.sqrt(4 / n); c = stats.t.ppf(1 - A / 2, df)
    return 1 - stats.nct.cdf(c, df, nc) + stats.nct.cdf(-c, df, nc)
n = first_n(int_power); put('interaction', n, 4 * n, final(n), 'subjects', '2 x 2 interaction, difference of differences 0.5 SD, per cell')
# regression f2 0.15, one predictor
N = first_n(lambda N: 1 - stats.ncf.cdf(stats.f.ppf(1 - A, 1, N - 2), 1, N - 2, 0.15 * N), lo=5); put('regression', N, N, final(N), 'subjects', 'f2 0.15, 1 predictor, noncentral F')
# counts: rate ratio 1.5, control mean 5 per unit time per unit; log rate ratio normal approximation (Signorini 1991 style)
l0, l1 = 5.0, 7.5; n = math.ceil((za + zb) ** 2 * (1 / l0 + 1 / l1) / math.log(1.5) ** 2)
put('counts', n, 2 * n, final(n), 'subjects', 'Poisson, mean 5 vs 7.5 per unit time, log rate ratio normal approximation', tol=2)
# repeated measures: 4 occasions, correlation 0.5, within-factor f 0.25 (G*Power repeated measures, within, epsilon 1)
mm, rho, gg = 3, 0.5, 2   # the walk names two groups; "Not sure" on the times is 3 (plan-routing.js F.times)
def rm_power(N, mm=mm, gg=gg):
    u = mm - 1; v = (N - gg) * (mm - 1); lam = 0.25 ** 2 * N * mm / (1 - rho)
    return 1 - stats.ncf.cdf(stats.f.ppf(1 - A, u, v), u, v, lam)
N = first_n(rm_power, lo=4); put('repeated', math.ceil(N / gg), N, final(math.ceil(N / gg)), 'subjects', '2 groups, 3 occasions, r 0.5, f 0.25 within effect (equal to the group x time interaction for 2 groups), epsilon 1 (G*Power repeated measures, within-between), N %d in all' % N, tol=1)
# repeated_one: the page's repeated-measures routing for one group measured on 4 occasions (the walk's rmanova answer with 4 named groups), same within form, power 0.90
N1 = first_n(lambda N: rm_power(N, mm=4, gg=1), lo=3); put('repeated_one', N1, N1, final(N1), 'subjects', '1 group, 4 occasions, r 0.5, f 0.25 within effect, epsilon 1 (G*Power repeated measures, within), power 0.90', tol=1)
# crossover AB/BA: paired t on within-subject differences, dz 0.5; subjects (all take both)
# AB/BA with a period term fitted: the treatment contrast has df N - 2 (not N - 1) and the two sequences are equal, so N is even (Jones and Kenward 2015, 2 x 2 design)
def xo_power(N):
    df = N - 2; c = stats.t.ppf(1 - A / 2, df); nc = 0.5 * math.sqrt(N)
    return 1 - stats.nct.cdf(c, df, nc) + stats.nct.cdf(-c, df, nc)
n = next(N for N in range(4, 5000, 2) if xo_power(N) >= PW); put('crossover', n, n, final(n), 'subjects', 'AB/BA, dz 0.5, period fitted: df N - 2, equal sequences (N even)')
# three groups survival (log-rank, 2 df): ncp = d sum p_k (theta_k - mean)^2, log HR (0, -ln2, -ln2 against control)? use HRs 1, 0.5, 0.5
th = [0, math.log(0.5), math.log(0.5)]; mth = sum(th) / 3; s2 = sum((t - mth) ** 2 for t in th) / 3
# events: the smallest whole number reaching 0.90 (the engine solves the exact events, so its n may sit one below: tol 3 kept);
# the control group's event share 0.5 as for two groups, each treated group 1 - 0.5^0.5, N = events / mean share
d = first_n(lambda d: 1 - stats.ncx2.cdf(stats.chi2.ppf(1 - A, 2), 2, d * s2), lo=3); msh3 = sum(shares([1, 0.5, 0.5])) / 3; per = math.ceil(d / msh3 / 3 - 1e-9)
put('survival_k', per, 3 * per, final(per), 'subjects', 'log-rank 3 groups, HR 1/0.5/0.5, %d events, control event share 0.5, mean share %.4f' % (d, msh3), tol=3)
W['survival_k']['events'] = d
# staggered entry: Lachin and Foulkes 1986 (Biometrics 42, 507-519), written from the paper, not from Tally: exponential survival in each
# group (control median 12, HR 0.5), uniform entry over R = 12, study ends at T = 24, losses to follow-up exponential at hazard eta the
# same in both groups, equal groups (Q = 1/2). The Plan's scale (l3h round 2, two science reviewers: the scale of the log-rank and Cox
# score test; Schoenfeld 1981, 1983; Lachin and Foulkes 1986 sec. 5; gsDesign nSurv) is the log hazard ratio: Var(log l-hat) = 1 / (n P(event)),
# so phi(l) = 1 / P(event | l) under H1 for each group and phi(lbar) under H0 at the pooled hazard lbar = (lambda_c + lambda_t) / 2:
#   N = [z_a sqrt(phi(lbar) (1/Qc + 1/Qt)) + z_b sqrt(phi(lc)/Qc + phi(lt)/Qt)]^2 / (log(lc / lt))^2.
# The paper's own hazard-difference test (phi(l) = l^2 / P(event), effect lc - lt) is kept as survival_accrual_difference (an option).
# P(event) is integrated numerically over entry time and event time (not the paper's closed form), so the reference is independent of it.
# Dropout: 10% lost by the minimum follow-up T - R = 12, eta = -ln(0.9) / 12 (QUESTIONS.md, 2026-12-10 "survival defaults"). With dropout
# modelled the page shows no further n / (1 - loss), so perGroupFinal = perGroup. The no-dropout N is kept as survival_accrual_nodrop.
from scipy import integrate as _ig
def lf_pevent(l, eta, R, T):
    # chance the event is seen: entry a ~ U(0, R), followed to T - a; event before loss and before T - a
    return _ig.dblquad(lambda t, a: l * math.exp(-(l + eta) * t) / R, 0, R, 0, lambda a: T - a, epsabs=1e-12, epsrel=1e-12)[0]
def lf_N(lc, lt, eta, R, T, scale='log'):
    if scale == 'log': phi = lambda l: 1 / lf_pevent(l, eta, R, T); eff = math.log(lc / lt)
    else: phi = lambda l: l * l / lf_pevent(l, eta, R, T); eff = lc - lt
    lb = (lc + lt) / 2
    return (za * math.sqrt(phi(lb) * 4) + zb * math.sqrt(2 * phi(lc) + 2 * phi(lt))) ** 2 / eff ** 2
lam0 = math.log(2) / 12; lam1 = lam0 * 0.5; R, T = 12.0, 24.0; eta = -math.log(0.9) / 12
N_lf, N_lf0, N_lfd = lf_N(lam0, lam1, eta, R, T), lf_N(lam0, lam1, 0.0, R, T), lf_N(lam0, lam1, eta, R, T, 'difference')
per, per0, perd = (math.ceil(x / 2 - 1e-9) for x in (N_lf, N_lf0, N_lfd))
put('survival_accrual', per, 2 * per, per, 'subjects', 'Lachin-Foulkes 1986, log hazard ratio scale, accrual 12, end 24, median 12, HR 0.5, dropout hazard -ln(0.9)/12 modelled (N %.2f); no dropout: N %.2f, %d per group; hazard-difference scale: N %.2f, %d per group' % (N_lf, N_lf0, per0, N_lfd, perd), tol=1)
W['survival_accrual_nodrop'] = dict(perGroup=per0, total=2 * per0, perGroupFinal=final(per0), totalFinal=None, unit='subjects', note='Lachin-Foulkes 1986, log hazard ratio scale, as survival_accrual without dropout (N %.2f)' % N_lf0, tol=1)
W['survival_accrual_difference'] = dict(perGroup=perd, total=2 * perd, perGroupFinal=perd, totalFinal=None, unit='subjects', note='Lachin-Foulkes 1986, the paper\'s hazard-difference test, as survival_accrual (N %.2f); an option, not the Plan\'s scale' % N_lfd, tol=1)
# equivalence TOST, margin 0.5 SD, true difference 0, alpha 0.05 each side
def _tp(n):
    df = 2 * (n - 1); se = math.sqrt(2 / n); c = stats.t.ppf(1 - A, df); nc = 0.5 / se
    # at zero true difference both one-sided tests reject when |T| < margin/se - c, T ~ central t(df)
    hi = nc - c
    return max(0.0, stats.t.cdf(hi, df) - stats.t.cdf(-hi, df)) if hi > 0 else 0.0
n = first_n(_tp); put('equivalence', n, 2 * n, final(n), 'subjects', 'TOST, margin 0.5 SD, true difference 0 (both one-sided t tests, central t at zero difference)', tol=1)

# ---- designs added by lanes L3a and L3b: independent references from the published formulas (never from Tally's code) ----
# Planning values are those the job's START-PROMPT names; where it names none (marked "ASSUMED") the value is the usual textbook one and
# the note says so, so a mismatch is first a question about the convention, then about the formula.
def final_h(n): return final(n)
# holders designs (l3h round 2): one rule, as holders and nested above: a two-sample t test on holder-level values, df 2 (c - 1), exact
# noncentral t; the variance of one holder's value is the mean over the arms of p (1 - p) DE / m (shares) or rate DE / m (mean counts,
# Poisson, exposure 1) (Donner and Klar 2000; Hayes and Moulton 2009, ch. 7, with the ICC form of the design effect)
def holders_t_n(diff, V):
    return first_n(lambda c: t_power(c, abs(diff) / math.sqrt(V)))
# cluster_prop (classroom): p1 0.5, Cohen h 0.5 (p2 0.7397), m 25 per class, ICC 0.2
DE25 = 1 + 24 * 0.2; ncl = holders_t_n(p2 - p1, (p1 * (1 - p1) + p2 * (1 - p2)) / 2 * DE25 / 25)
put('cluster_prop', ncl, 2 * ncl, final(ncl), 'holders', 'p1 0.5, h 0.5 (p2 %.4f), m 25, ICC 0.2, DE %.1f, t test on class shares (df 2c - 2); the old z x DE / m with the Fleiss-Tytun-Ury n gave %d' % (p2, DE25, math.ceil(nftu * DE25 / 25 - 1e-9)))
# cluster_counts: rate ratio 1.5 on a control mean of 5 per unit time (ASSUMED, as the counts walk), m 10, ICC 0.2
DE10 = 1 + 9 * 0.2; ncc = holders_t_n(l1 - l0, (l0 + l1) / 2 * DE10 / 10)
put('cluster_counts', ncc, 2 * ncc, final(ncc), 'holders', 'rate ratio 1.5, control mean 5 (ASSUMED), m 10, ICC 0.2, DE %.1f, t test on holder mean counts (df 2c - 2)' % DE10)
# rank2: Wilcoxon-Mann-Whitney, normal-theory n of the t test (d 0.5) divided by the asymptotic relative efficiency 0.864 (the START-PROMPT's 1/0.864)
n_t = first_n(lambda n: t_power(n, 0.5)); nr = math.ceil(n_t / 0.864 - 1e-9)
put('rank2', nr, 2 * nr, final(nr), 'subjects', 't test n %d / 0.864 (Lehmann, Noether 1/0.864 inflation), d 0.5' % n_t, tol=2)
# chisq: Cohen's w 0.3 (medium), 3 x 2 table (df 2) (ASSUMED), noncentral chi-squared with lambda = w^2 N; total N
Nw = next(N for N in range(10, 5000) if 1 - stats.ncx2.cdf(stats.chi2.ppf(1 - A, 2), 2, 0.09 * N) >= PW)
put('chisq', math.ceil(Nw / 3), Nw, final(math.ceil(Nw / 3)), 'subjects', "Cohen's w 0.3, df 2 (ASSUMED), noncentral chi-squared lambda = w^2 N, N total %d" % Nw, tol=3)
# noninferiority: margin 0.5 SD, true difference 0, one-sided alpha 0.025 (ASSUMED: the 95% two-sided CI), exact noncentral-t-free central t at zero difference
def ni_power(n):
    df = 2 * (n - 1); se = math.sqrt(2 / n); return stats.t.cdf(0.5 / se - stats.t.ppf(1 - 0.025, df), df)
n = first_n(ni_power); put('noninferiority', n, 2 * n, final(n), 'subjects', 'margin 0.5 SD, true difference 0, one-sided alpha 0.025 (ASSUMED), t on the difference', tol=1)
# variance: F test of two variances, ratio 2 (ASSUMED), two-sided 0.05, power from the central F scaled by the ratio
def var_power(n):
    d = n - 1; lo, hi = stats.f.ppf(A / 2, d, d), stats.f.ppf(1 - A / 2, d, d); R = 2.0
    return stats.f.cdf(lo / R, d, d) + 1 - stats.f.cdf(hi / R, d, d)
n = first_n(var_power); put('variance', n, 2 * n, final(n), 'subjects', 'variance ratio 2 (ASSUMED), F test two-sided 0.05', tol=1)
# partial_cor: partial r 0.3 given q = 1 other measure (ASSUMED). Exact power (l3i, 11 Dec 2026): under multivariate normality the sample
# partial correlation given q variables has the distribution of a simple correlation from n' = N - q pairs (Fisher 1924), so its density is
# r_pdf above with n - q; the test is the t test of the partial r, t = r sqrt(df / (1 - r^2)) with df = N - 2 - q, so the critical r is
# t_c / sqrt(t_c^2 + df). Smallest N whose two-sided power reaches 0.90. The Fisher z formula (n - 3 - q) is kept in the note.
def pcor_power(N, rho=0.3, q=1):
    df = N - 2 - q; tc = stats.t.ppf(1 - A / 2, df); rc = tc / math.sqrt(tc * tc + df)
    return integrate.quad(lambda r: r_pdf(r, N - q, rho), rc, 1)[0] + integrate.quad(lambda r: r_pdf(r, N - q, rho), -1, -rc)[0]
npc = first_n(pcor_power, lo=10); pc_tab = {N: pcor_power(N) for N in (npc - 1, npc, npc + 1)}
put('partial_cor', npc, npc, final(npc), 'subjects', 'partial r 0.3, 1 covariate (ASSUMED), exact density of r with n - q (Fisher 1924), t test df N - 3; power by N: %s; Fisher z with n - 3 - 1 gives %d' % (', '.join('%d %.4f' % kv for kv in pc_tab.items()), math.ceil(((za + zb) / math.atanh(0.3)) ** 2 + 3 + 1)))
# nested (cells or readings in units, pooled in each) and three_level: Eldridge-style design effect with m 4 and ICC 0.2 (ASSUMED), as the holders walk
put('nested', n if False else first_n(lambda n: t_power(n, 0.5 / math.sqrt(DE / 4))), 2 * first_n(lambda n: t_power(n, 0.5 / math.sqrt(DE / 4))), final(first_n(lambda n: t_power(n, 0.5 / math.sqrt(DE / 4)))), 'holders', 'm 4, ICC 0.2, DE 1.6 (ASSUMED), d 0.5, t on unit means', tol=2)
# three_level: units (3 readings, one of the three readings the walk answers, s_repeat_n; not the page's Not sure) in subclusters (4 per cluster, the walk's answer) in clusters, ICC 0.2 within a subcluster and 0.1 within a cluster (Teerenstra et al. 2008, as the page's planning values):
# design effect 1 + (n - 1) rho2 + n (m - 1) rho3, clusters compared by a t test on cluster means with the effect divided by sqrt(DE / (n m))
n3, m3 = 3, 4; DE3 = 1 + (n3 - 1) * 0.2 + n3 * (m3 - 1) * 0.1; nth = first_n(lambda n: t_power(n, 0.5 / math.sqrt(DE3 / (n3 * m3))))
put('three_level', nth, 2 * nth, final(nth), 'holders', 'Teerenstra three-level design effect %.1f (3 readings, 4 subclusters, ICC 0.2 and 0.1, planning values), d 0.5, t on cluster means' % DE3, tol=1)
# log_ratio: "Not sure" on the ratio leaves the effect to the engine's own planning value, a standardised difference d 0.5 on the log scale (Cohen 1988); the spread is then not used
n = first_n(lambda n: t_power(n, 0.5)); put('log_ratio', n, 2 * n, final(n), 'subjects', 'ratio Not sure: d 0.5 on the log scale (the spread cancels), exact t; a ratio of 1.5 with CV 0.5 would need %d' % first_n(lambda n: t_power(n, math.log(1.5) / math.sqrt(math.log(1.25)))))
# kappa 0.4 to 0.6, prevalence 0.5, 2 categories: Donner-Eliasziw (1992) goodness-of-fit closed form. Cell probabilities
# (p^2 + pq k, 2pq (1 - k), q^2 + pq k); n = (z_{1-a/2} + z_power)^2 / sum over cells (P1 - P0)^2 / P0. Not rounded up before the check: 220.66 -> 221 (0.80: 164.83 -> 165).
def kappa_cells(k, p=0.5):
    q = 1 - p
    return [p * p + p * q * k, 2 * p * q * (1 - k), q * q + p * q * k]
P0, P1 = kappa_cells(0.4), kappa_cells(0.6)
n_exact = (za + zb) ** 2 / sum((b1 - b0) ** 2 / b0 for b0, b1 in zip(P0, P1)); n = math.ceil(n_exact - 1e-9)
put('kappa', n, n, final(n), 'subjects', 'kappa 0.4 to 0.6, 2 categories, prevalence 0.5, two-sided 0.05: Donner-Eliasziw 1992 closed form, n = %.2f' % n_exact)

# survival_nph: simulation of the two-sided log-rank test (alpha 0.05). Control hazard ln 2 (median 1); treatment HR 1 up to t 0.25, then 0.5;
# uniform accrual over [0, 1], follow-up ends at 2; exponential dropout, 10% by the shortest follow-up (t 1; the same loss rule as staggered
# entry, QUESTIONS.md 2026-12-10 "survival defaults"; l3h: was 10% by t 2); equal groups; seed 20261210, 20000 reps (SE of power 0.002).
# Total N tried: 360, 368, 376 (the engine gives 367); the one whose power is nearest 0.90 is the reference, tol 8 (one step of the grid).
# The dropout is modelled, so the page adds no n / (1 - loss): perGroupFinal = perGroup.
def logrank_power(N, rng, reps=20000, chunk=4000):
    lam, dl, HR, eta = math.log(2), 0.25, 0.5, -math.log(0.9) / 1
    n1 = N // 2; hit = 0
    for _ in range(reps // chunk):
        g = np.zeros((chunk, N), bool); g[:, n1:] = True
        E = rng.exponential(1, (chunk, N)); t0 = E / lam
        t1 = np.where(E < lam * dl, E / lam, dl + (E - lam * dl) / (HR * lam)); t = np.where(g, t1, t0)
        adm = 2 - rng.uniform(0, 1, (chunk, N)); drop = rng.exponential(1 / eta, (chunk, N))
        c = np.minimum(adm, drop); ev = t <= c; y = np.minimum(t, c)
        o = np.argsort(y, 1); g = np.take_along_axis(g, o, 1); ev = np.take_along_axis(ev, o, 1)
        Y = N - np.arange(N); Y1 = (N - n1) - np.concatenate([np.zeros((chunk, 1)), np.cumsum(g, 1)[:, :-1]], 1)
        p = Y1 / Y; O = (ev & g).sum(1); Ex = (ev * p).sum(1); V = (ev * p * (1 - p)).sum(1)
        hit += (np.abs((O - Ex) / np.sqrt(V)) > za).sum()
    return hit / reps
rng_n = np.random.default_rng(20261210); nph_tab = {N: logrank_power(N, rng_n) for N in (360, 368, 376)}
N = min(nph_tab, key=lambda m: abs(nph_tab[m] - PW))   # nearest to 0.90: the grid is 8 apart and the simulation SE is 0.002, so a strict first-at-or-above would depend on the seed
put('survival_nph', N // 2, N, N // 2, 'subjects', 'log-rank simulation (two-sided 0.05, control hazard ln 2, HR 1 to t 0.25 then 0.5, accrual 1, end 2, dropout 10%% by the shortest follow-up 1, modelled, seed 20261210, 20000 reps); power by total N: %s' % ', '.join('%d %.4f' % kv for kv in nph_tab.items()), tol=8)

# paper summaries: SD from what a paper prints, then n for a smallest difference of 5 units, two groups, exact t
P = {}
def summ(id, sd_paper, how, n_paper):
    # Tally's primary button takes Browne's upper 80% limit of the paper's SD (a deliberate conservative recommendation; QUESTIONS.md, 2026-12-10 plan-novice L3f):
    # the sd field is the paper's own SD (the walk reads it from a.sizing.sdSource.sd), sdBrowne the SD the user takes and perGroup is sized with: s sqrt((n - 1) / chi2_0.20(n - 1)), n the paper's own n
    sd = sd_paper * math.sqrt((n_paper - 1) / stats.chi2.ppf(0.20, n_paper - 1)); how = how + '; SD as printed %.4f, Browne upper 80%% limit %.4f' % (sd_paper, sd)
    d = 5.0 / sd; n = first_n(lambda n: t_power(n, d)); P[id] = dict(sd=round(sd_paper, 4), sdBrowne=round(sd, 4), perGroup=n, total=2 * n, perGroupFinal=final(n), how=how)
n_p = 16; summ('paper_mean_se', 1.5 * math.sqrt(n_p), 'mean 20 +/- SE 1.5, n 16: SD = SE x sqrt(n)', n_p)
lo, hi = 14.2, 25.8; summ('paper_ci', math.sqrt(n_p) * (hi - lo) / (2 * stats.t.ppf(0.975, n_p - 1)), '95% CI 14.2 to 25.8 of one mean, n 16: SD = sqrt(n) x width / (2 t(0.975, n-1))', n_p)
nq = 25; q1, q3 = 14.0, 26.0; summ('paper_median_iqr', (q3 - q1) / (2 * stats.norm.ppf((0.75 * nq - 0.125) / (nq + 0.25))), 'median 20, IQR 14 to 26, n 25: Wan 2014 C3, SD = (q3 - q1) / (2 Phi^-1((0.75 n - 0.125) / (n + 0.25)))', nq)
# Browne upper 80% limit of a pilot SD (n 10, s 4): s sqrt((n-1)/chi2_0.20(n-1))
P['browne_pilot'] = dict(sd=round(4 * math.sqrt(9 / stats.chi2.ppf(0.20, 9)), 4), how='pilot SD 4, n 10: Browne upper 80% limit')

for k, v in W.items():
    if v is None: continue
    v['totalFinal'] = v['perGroupFinal'] * (v['total'] // v['perGroup'] if v['perGroup'] else 1)
out = dict(alpha=A, power=PW, loss=LOSS, source='SciPy %s' % __import__('scipy').__version__, walks=W, paper=P)
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, 'walk-refs.json'), 'w'), indent=1)
with open(os.path.join(here, 'walk-refs.txt'), 'w') as f:
    for k, v in list(W.items()) + list(P.items()):
        if v is None: continue
        f.write('%-18s %s\n' % (k, json.dumps(v)))
print(open(os.path.join(here, 'walk-refs.txt')).read())
