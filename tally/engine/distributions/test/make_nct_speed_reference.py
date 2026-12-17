# Reference for the noncentral t (catalogue 1.21, calculator nct speed job, 26 Nov 2026): lower tail, upper tail and
# density by mpmath (1.4.1, 40 digits) straight from the definition T = (Z + nc) / sqrt(V / df), independent of
# Boost.Math and of the calculator's own integrals (they integrate over Z, this over V):
#   P(T <= x) = integral over u > 0 of Phi(x sqrt(u / df) - nc) chi2_df(u) du   (the upper tail with Phi(nc - x sqrt(u/df)))
#   f(x)      = integral over u > 0 of sqrt(u / df) phi(x sqrt(u / df) - nc) chi2_df(u) du
# Each integral is done twice (substitution u = e^s, tanh-sinh over s within -max(400, 120/df) and +30 of the peak, the rest below 1e-40 of the value, split at two sets of points); a value
# is kept only where the two agree to 1e-20 relative. Run: python3 -I make_nct_speed_reference.py > nct_speed_reference.json
# and, for the points the review of round 1 asked for, python3 -I make_nct_speed_reference.py extra > nct_speed_reference_2.json
import json, sys, mpmath as mp
mp.mp.dps = 40
def lnchi2(u, v): return (v / 2 - 1) * mp.log(u) - u / 2 - (v / 2) * mp.log(2) - mp.loggamma(v / 2)
def integral(lng, v):
    left = max(400, 120 / v)   # the left side falls as e^(df s / 2): far longer at df 0.01
    # lng(s): ln of the integrand in s = ln u, the Jacobian u included
    grid = [mp.mpf(s) / 4 for s in range(-2400, 240)]
    vals = [lng(s) for s in grid]
    smax = grid[max(range(len(grid)), key=lambda i: vals[i])]
    L0 = lng(smax)
    g = lambda s: mp.exp(lng(s) - L0)
    a = mp.quad(g, [smax - left, smax - 100, smax - 40, smax - 10, smax, smax + 10, smax + 30])
    b = mp.quad(g, [smax - left - 20, smax - 150, smax - 30, smax - 3, smax - 1, smax + 1, smax + 3, smax + 40], maxdegree=10)
    if abs(a - b) > mp.mpf('1e-20') * abs(a): return None
    return mp.exp(L0) * a
def lnPhi(t):
    if t < -1e6: return -t * t / 2 - mp.log(-t) - mp.log(2 * mp.pi) / 2 + mp.log(1 - 1 / t**2 + 3 / t**4)   # error below 1e-34
    if t > 40: return -mp.exp(lnPhi(-t))   # ln(1 - q) = -q to 1e-300
    return mp.log(mp.ncdf(t))
def ref(v, d, x):
    v, d, x = mp.mpf(v), mp.mpf(d), mp.mpf(x)
    low = integral(lambda s: lnPhi(x * mp.sqrt(mp.exp(s) / v) - d) + lnchi2(mp.exp(s), v) + s, v)
    up = integral(lambda s: lnPhi(d - x * mp.sqrt(mp.exp(s) / v)) + lnchi2(mp.exp(s), v) + s, v)
    den = integral(lambda s: s / 2 - mp.log(v) / 2 - (x * mp.sqrt(mp.exp(s) / v) - d) ** 2 / 2 - mp.log(2 * mp.pi) / 2 + lnchi2(mp.exp(s), v) + s, v)
    return low, up, den
out = []
CASES = {(0.3, 37): [-1e6, -100, -1, 0.5, 5, 1e3], (1.5, 37): [-1e6, -100, -1, 0.1, 0.5, 1, 30, 1e3, 1e6], (2, -35): [-1e6, -30, -1, 1, 100, 1e6],
         (3, -20): [-1e5, -50, 1, 30, 1e5], (5, 8): [-1e6, -30, -5, -1, 0, 1, 3, 8, 30], (5, 2): [-100, -5, 2, 100], (30, 20): [-1e6, -5, 10, 20, 40],
         (50, 100): [-10, 10, 50, 70, 100, 150, 300], (1e4, 100): [-200, -1, 1, 50, 97, 100, 103, 200], (0.3, 100): [-1e6, -1, 1, 100, 1e6], (12, 20): [-1e6, -3, 25]}
if sys.argv[1:] == ['extra']:   # review round 1 (26 Nov 2026), polish: df 0.01, 0.05, 120 and 700 with nc 8 and 35
    CASES = {(v, d): [-30, -1e3, 30, 1e3] for v in (0.01, 0.05, 120, 700) for d in (8, 35, -8, -35)}
for (v, d), xs in CASES.items():
    for x in xs:
        low, up, den = ref(v, d, x)
        out.append({'df': v, 'nc': d, 'x': x, 'lower': None if low is None else mp.nstr(low, 17), 'upper': None if up is None else mp.nstr(up, 17), 'density': None if den is None else mp.nstr(den, 17)})
print(json.dumps({'source': 'mpmath 1.4.1, 40 digits, make_nct_speed_reference.py (26 Nov 2026)', 'points': out}, indent=0))
