# Reference for the gauge ratio interval theta = part/GRR (crossed, balanced): MLS bounds of Ting, Burdick, Graybill,
# Jeyaratnam and Lu (1990), as in Burdick and Graybill (1992) section 3.5, on delta(R) = part - R GRR, written here
# from the published formulas (not from gauge.mjs) and inverted by scipy brentq (rtol 1e-15).
# Upper bound: U(theta) = -L(-theta), i.e. the G* term among the negative terms. SciPy quantiles.
# Run: python3 -I test/make_refs_ratio.py > test/refs-ratio.json  (SciPy 1.18.1, Python 3)
import json, math, sys
import scipy
from scipy.stats import chi2, f
from scipy.optimize import brentq

def lower(terms, a):
    # terms: list of (c, ms, df); L = est - sqrt(VL)
    est = sum(c * m for c, m, _ in terms)
    P = [t for t in terms if t[0] > 0 and t[1] > 0]; Q = [t for t in terms if t[0] < 0 and t[1] > 0]
    G = lambda n: 1 - 1 / (chi2.ppf(1 - a, n) / n)
    H = lambda n: 1 / (chi2.ppf(a, n) / n) - 1
    VL = sum((G(n) * c * m) ** 2 for c, m, n in P) + sum((H(n) * c * m) ** 2 for c, m, n in Q)
    for cq, mq, nq in P:
        for cr, mr, nr in Q:
            F = f.ppf(1 - a, nq, nr)
            VL += ((F - 1) ** 2 - (G(nq) * F) ** 2 - H(nr) ** 2) / F * cq * (-cr) * mq * mr
    if len(P) > 1 and len(Q) > 0:
        for i in range(len(P)):
            for j in range(i + 1, len(P)):
                (ci, mi, ni), (cj, mj, nj) = P[i], P[j]
                n = ni + nj
                gs = ((1 - n / chi2.ppf(1 - a, n)) ** 2 * n * n / (ni * nj) - G(ni) ** 2 * ni / nj - G(nj) ** 2 * nj / ni) / (len(P) - 1)
                VL += gs * ci * cj * mi * mj
    return est - math.sqrt(max(0.0, VL))

def upper(terms, a):
    return -lower([(-c, m, n) for c, m, n in terms], a)

def ratio(ms, p, o, r, conf):
    mP, mO, mPO, mE = ms; a = (1 - conf) / 2
    dP, dO, dPO, dE = p - 1, o - 1, (p - 1) * (o - 1), p * o * (r - 1)
    terms = lambda R: [(1 / (o * r), mP, dP), (-R / (p * r), mO, dO), (-1 / (o * r) - R * (p - 1) / (p * r), mPO, dPO), (-R * (r - 1) / r, mE, dE)]
    def end(fun):
        if fun(0) <= 0: return 0.0
        hi = 1.0
        while fun(hi) > 0: hi *= 2
        return brentq(fun, 0, hi, xtol=1e-300, rtol=1e-15, maxiter=1000)
    return end(lambda R: lower(terms(R), a)), end(lambda R: upper(terms(R), a))

# mean squares (part, operator, interaction, error): the three refs-qc5.json studies' aov values, then hand-chosen sets
# covering o = 2 (operator df 1), r = 2, a near-zero interaction, a 90 % level and a lower end at 0
qc5 = json.load(open(sys.argv[1]))['cases'] if len(sys.argv) > 1 else {}
cases = []
for name, c in qc5.items():
    p, o = len(set(c['parts'])), len(set(c['operators'])); r = len(c['values']) // (p * o)
    cases.append(dict(name=name, ms=c['ratio']['ms'], p=p, o=o, r=r, confidence=0.95))
cases += [
    dict(name='o2_r3', ms=[6.3, 1.9, 0.41, 0.33], p=10, o=2, r=3, confidence=0.95),
    dict(name='p5_o2_r2', ms=[2.2, 0.15, 0.6, 0.45], p=5, o=2, r=2, confidence=0.95),
    dict(name='p20_o4_r3_tinyPO', ms=[40.0, 3.1, 0.2001, 0.2], p=20, o=4, r=3, confidence=0.95),
    dict(name='p10_o3_r2_90', ms=[12.5, 0.9, 0.7, 0.35], p=10, o=3, r=2, confidence=0.90),
    dict(name='lower_zero', ms=[0.9, 2.5, 0.8, 0.6], p=6, o=3, r=2, confidence=0.95),
]
for c in cases:
    L, U = ratio(c['ms'], c['p'], c['o'], c['r'], c['confidence'])
    c['lower'], c['upper'] = L, U
print(json.dumps(dict(source='make_refs_ratio.py', scipy=scipy.__version__, python=sys.version.split()[0], cases=cases), indent=1))
