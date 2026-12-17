# Third opinion for tally/engine/distributions R grid 2 (test/r2_reference.json): where Tally and R
# differ by more than the family tolerance, the value is recomputed with mpmath (60 digits), using the
# same formulas as make_reference.py (Poisson mixtures for noncentral chi-squared and F; integral and
# Lenth series for noncentral t). cdf/sf: the value itself. quantile/isf: the root of cdf(x) = p
# (sf(x) = p), 0 or Inf when the root is outside the doubles, else found by bisection on log x (asinh x for t), bracketed outward from both answers.
# Run: python3 test/make_r2_referee.py <cells.json>   (cells: [{fn, args, tally, r}]; writes r2_referee.json;
# a second argument 'merge' keeps the cells of the existing file that were not recomputed)
import json, os, sys, signal
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'make_reference.py')).read()
exec(src[:src.index('# ---- discrete families')])
from mpmath import mpf, log, asinh, sinh, exp, nstr, isinf
# make_reference.py stops the Poisson mixture at weights below 1e-110, too early for tails near
# 1e-300: here it stops below 1e-400 (past the mode), so the far noncentral tails are complete.
def mix_terms(lam):
    m = lam / 2
    if m == 0: return [(0, mpf(1))]
    out, j = [], 0
    while True:
        w = pois_w(j, m)
        if j > m and w < mpf(10) ** -400: return out
        out.append((j, w)); j += 1
# The upper tail of the F mixture takes b / (b + a x) directly (make_reference.py uses 1 - y, which
# loses every digit when the tail is near 1e-300).
def c_ncf(x, a, b, lam):
    y, z, lo, up = a * x / (b + a * x), b / (b + a * x), mpf(0), mpf(0)
    for j, w in mix_terms(lam):
        lo += w * betainc(a / 2 + j, b / 2, 0, y, regularized=True)
        up += w * betainc(b / 2, a / 2 + j, 0, z, regularized=True)
    return lo, up
# make_reference.py keeps the worst integral-series gap over its whole run, and only for tails above
# 1e-60, so a far tail rests on the integral alone (which loses the tail once |x| is huge: at
# nct(-1.08e33, 3, 1) it gives 1.9e-112 where the series gives 1e-100). Here each cell is judged on its
# own, both tails must agree whatever their size, and the series runs at 400 digits (120 cannot hold
# 1 - c for a tail below 1e-120). A cell where they disagree gets no value (its note says so).
src_s = src[src.index('def nct_series'):src.index('nct_worst = ')].replace('mp.dps = 120', 'mp.dps = 400')
exec(src_s)
def c_nct1(x, v, d):
    a = nct_quad(x, v, d)
    assert abs(a[0] + a[1] - 1) < mpf(10) ** -40, ("nct integral: tails do not sum to 1", x, v, d)
    if v >= 1000 and abs(d) >= 50: return a
    b = nct_series(x, v, d)
    for u, w in zip(a, b):
        assert abs(u - w) <= mpf(10) ** -25 * abs(w), ("nct: integral and series disagree", x, v, d)
    return a
FUN = {'norm': c_norm, 't': c_t, 'f': c_f, 'chi2': c_chi2, 'beta': c_beta, 'gamma': c_gamma,
       'nct': c_nct1, 'ncchi2': c_ncchi2, 'ncf': c_ncf}
def tails(fam, x, pars):
    if fam in ('t', 'nct', 'norm'): return FUN[fam](mpf(x), *map(M, pars))
    if x <= 0: return mpf(0), mpf(1)
    if fam == 'beta' and x >= 1: return mpf(1), mpf(0)
    return FUN[fam](mpf(x), *map(M, pars))
def root(fam, kind, p, pars, starts):
    real = fam in ('t', 'nct', 'norm')
    to_x = (lambda u: sinh(u)) if real else (lambda u: exp(u))
    to_u = (lambda x: asinh(mpf(x))) if real else (lambda x: log(mpf(x)))
    side = 0 if kind == 'quantile' else 1
    # Out of the double range (positive families only): the correctly rounded answer is 0 below, Inf above.
    if not real:
        if side == 0 and tails(fam, 5e-324, pars)[0] >= p: return mpf(0)
        if side == 1 and tails(fam, 1.7976931348623157e308, pars)[1] >= p: return mpf('inf')
        if side == 0 and tails(fam, 1.7976931348623157e308, pars)[0] <= p: return mpf('inf')
        if side == 1 and tails(fam, 5e-324, pars)[1] <= p: return mpf(0)
    def g(u):   # increasing in u
        v = tails(fam, to_x(u), pars)[side]
        if v <= 0: return mpf(-1e9) if side == 0 else mpf(1e9)
        d = log(v) - log(mpf(p))
        return d if side == 0 else -d
    # JSON carries Inf and NaN as null: those starts are skipped, as are starts beyond 1e150 (R's
    # noncentral qt returns about +-1.34e154 when it fails; mpmath's erfc overflows there).
    us = [to_u(x) for x in starts if x is not None and x == x and abs(x) <= 1e150 and (real or x > 0)]
    if not us: us = [mpf(0)]
    lo = hi = us[0]
    for u in us: lo, hi = min(lo, u), max(hi, u)
    step = mpf(0.01) + abs(hi - lo)
    while g(lo) > 0: lo -= step; step *= 2
    step = mpf(0.01) + abs(hi - lo)
    while g(hi) < 0: hi += step; step *= 2
    for _ in range(200):
        mid = (lo + hi) / 2
        if g(mid) < 0: lo = mid
        else: hi = mid
        if abs(to_x(hi) - to_x(lo)) <= mpf(10) ** -18 * abs(to_x(mid)): break
    return to_x((lo + hi) / 2)
class Late(Exception): pass
def late(*_): raise Late()
signal.signal(signal.SIGALRM, late)
out = []
for c in json.load(open(sys.argv[1])):
    fam, kind = c['fn'].split('_'); a = c['args']
    signal.alarm(120)
    try:
        if kind in ('cdf', 'sf'): v = tails(fam, a[0], a[1:])[0 if kind == 'cdf' else 1]
        else: v = root(fam, kind, a[0], a[1:], [c['tally'], c['r']])
        out.append({'fn': c['fn'], 'args': a, 'mp': ('Infinity' if v == mpf('inf') else '-Infinity' if v == -mpf('inf') else nstr(v, 20))})
    except Late: out.append({'fn': c['fn'], 'args': a, 'mp': None, 'note': 'mpmath over 120 s'})
    except Exception as e: out.append({'fn': c['fn'], 'args': a, 'mp': None, 'note': 'mpmath failed: ' + str(e)[:80]})
    finally: signal.alarm(0)
    print(len(out), c['fn'], a, out[-1].get('mp'), flush=True, file=sys.stderr)
prev = os.path.join(here, 'r2_referee.json')
if len(sys.argv) > 2 and os.path.exists(prev):   # merge: keep earlier cells not recomputed
    done = {(v['fn'], tuple(v['args'])) for v in out}
    out += [v for v in json.load(open(prev))['values'] if (v['fn'], tuple(v['args'])) not in done]
json.dump({'mpmath': mp.dps, 'values': out}, open(os.path.join(here, 'r2_referee.json'), 'w'), indent=0)
