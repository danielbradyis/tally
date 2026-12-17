"""Independent NumPy/SciPy simulation of Tally's stated power model (prompt text only).
Job Y, 12 November 2026: written by a subagent that read only the education, education-places, sports-mixed and
mice-m prompt files, never Tally's code. Its pooled 200,000-run figures (two seeds) are fixtures/power-lean-refs.json,
used by power-lean.test.mjs. Needs NumPy and SciPy (not installed by the tester).
Usage: python3 -I make_lean_refs.py [runs] (prints the table; the fixture pools the two seeds by hand)
MIT License, Copyright (c) 2026 Daniel Brady."""
import sys, numpy as np
from scipy import stats

RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 200_000
CHUNK = 50_000

def welch_p(a, b):
    # a, b: (runs, k) holder values; returns two-sided p and sign of mean(b)-mean(a)
    na, nb = a.shape[1], b.shape[1]
    va, vb = a.var(axis=1, ddof=1) / na, b.var(axis=1, ddof=1) / nb
    d = b.mean(1) - a.mean(1)
    se = np.sqrt(va + vb)
    t = d / se
    df = (va + vb) ** 2 / (va ** 2 / (na - 1) + vb ** 2 / (nb - 1))
    return 2 * stats.t.sf(np.abs(t), df), d

def sex_holder_design(rng, n, k, m, delta, sd, holder_share, sex_share, holder_of_total, rnd=True):
    """k holders per side, m subjects per holder, sexes alternate F,M through subjects in order
    (side A first, then side B). Sex variance = sex_share*sd^2, males +2*sqrt(sex_share)*sd above females.
    holder_of_total False: holder share applies to what is left after sex (0.8 sd^2); True: of total."""
    N = 2 * k * m
    sex = np.arange(N) % 2              # 0 female, 1 male
    side = np.repeat([0, 1], k * m)
    holder = np.repeat(np.arange(2 * k), m)
    rest = (1 - sex_share) * sd ** 2
    vh = holder_share * (sd ** 2 if holder_of_total else rest)
    ve = rest - vh if not holder_of_total else (1 - sex_share - holder_share) * sd ** 2
    sexeff = (sex - 0.5) * 2 * np.sqrt(sex_share) * sd
    u = rng.standard_normal((n, 2 * k)) * np.sqrt(vh)
    e = rng.standard_normal((n, N)) * np.sqrt(ve)
    y = 25 + sexeff + delta * side + u[:, holder] + e
    if rnd: y = np.round(y, 2)
    hv = np.empty((n, 2 * k))
    for h in range(2 * k):
        idx = holder == h
        f = idx & (sex == 0); mm = idx & (sex == 1)
        hv[:, h] = 0.5 * (y[:, f].mean(1) + y[:, mm].mean(1))
    return welch_p(hv[:, :k], hv[:, k:])

def ancova_p(sa, ea, sb, eb):
    # holder means: start s, end e per side (runs, k). Common slope, df = 2k-3
    k = sa.shape[1]
    s = np.concatenate([sa, sb], 1); e = np.concatenate([ea, eb], 1)
    g = np.r_[np.zeros(k), np.ones(k)]
    n = s.shape[0]
    # build full design per run: [1, g, s]
    Xf = np.empty((n, 2 * k, 3)); Xf[:, :, 0] = 1; Xf[:, :, 1] = g; Xf[:, :, 2] = s
    XtX = np.einsum('rij,rik->rjk', Xf, Xf); Xty = np.einsum('rij,ri->rj', Xf, e)
    beta = np.linalg.solve(XtX, Xty[..., None])[..., 0]
    res = e - np.einsum('rij,rj->ri', Xf, beta)
    df = 2 * k - 3
    s2 = (res ** 2).sum(1) / df
    inv = np.linalg.inv(XtX)
    se = np.sqrt(s2 * inv[:, 1, 1])
    t = beta[:, 1] / se
    return 2 * stats.t.sf(np.abs(t), df), beta[:, 1]

def mice_m(rng, n, delta, reading, k=6, m=4, sd=2.45403, hs=0.2, rho=0.5, rnd=True):
    """reading 'shared': one holder effect for start and end, within-holder corr rho.
       'corr': holder effects at start and end also correlated rho.
       'indep': independent holder effects at start and end."""
    H = 2 * k; N = H * m
    vh, ve = hs * sd ** 2, (1 - hs) * sd ** 2
    u1 = rng.standard_normal((n, H))
    if reading == 'shared': u2 = u1
    elif reading == 'corr': u2 = rho * u1 + np.sqrt(1 - rho ** 2) * rng.standard_normal((n, H))
    else: u2 = rng.standard_normal((n, H))
    z1 = rng.standard_normal((n, N)); z2 = rho * z1 + np.sqrt(1 - rho ** 2) * rng.standard_normal((n, N))
    holder = np.repeat(np.arange(H), m); side = np.repeat([0, 1], k * m)
    st = 25 + np.sqrt(vh) * u1[:, holder] + np.sqrt(ve) * z1
    en = 25 + delta * side + np.sqrt(vh) * u2[:, holder] + np.sqrt(ve) * z2
    if rnd: st, en = np.round(st, 2), np.round(en, 2)
    sm = st.reshape(n, H, m).mean(2); em = en.reshape(n, H, m).mean(2)
    return ancova_p(sm[:, :k], em[:, :k], sm[:, k:], em[:, k:])

def run(fn, seed):
    rng = np.random.default_rng(seed)
    any_, up = 0, 0; done = 0
    while done < RUNS:
        n = min(CHUNK, RUNS - done)
        p, d = fn(rng, n)
        any_ += (p < 0.05).sum(); up += ((p < 0.05) & (d > 0)).sum(); done += n
    return any_ / RUNS, up / RUNS

def se(p): return 100 * np.sqrt(p * (1 - p) / RUNS)

packs = {
 'education (4+4 holders of 3, hs .25)': dict(k=4, m=3, hs=0.25, tally=(56.7, 4.6)),
 'education-places (3+3 holders of 4, hs .05)': dict(k=3, m=4, hs=0.05, tally=(55.3, 3.5)),
 'sports-mixed (4+4 holders of 3, hs .2)': dict(k=4, m=3, hs=0.2, tally=(60.3, 4.5)),
}
rows = []
for name, c in packs.items():
    for hot in (False, True):
        lab = 'holder share of what is left after sex' if not hot else 'holder share of total'
        for which, delta in (('P1', 6.0), ('P2', 0.0)):
            for seed in (20261112, 987654321):
                fn = lambda rng, n: sex_holder_design(rng, n, c['k'], c['m'], delta, 5.0, c['hs'], 0.2, hot)
                a, u = run(fn, seed)
                rows.append((name, lab, which, seed, a, u, c['tally'][0 if which == 'P1' else 1]))
for reading in ('shared', 'corr', 'indep'):
    for which, delta in (('P1', 2.0), ('P2', 0.0)):
        for seed in (20261112, 987654321):
            fn = lambda rng, n: mice_m(rng, n, delta, reading)
            a, u = run(fn, seed)
            rows.append(('mice-m (6+6 cages of 4, ANCOVA)', 'holder effect ' + reading, which, seed, a, u, 82.7 if which == 'P1' else 5.9))
print(f"runs per figure: {RUNS}")
print("pack | reading | figure | seed | p<.05 any direction (SE) | p<.05 and upward (SE) | Tally")
for r in rows:
    print(f"{r[0]} | {r[1]} | {r[2]} | {r[3]} | {100*r[4]:.2f} ({se(r[4]):.2f}) | {100*r[5]:.2f} ({se(r[5]):.2f}) | {r[6]}")
