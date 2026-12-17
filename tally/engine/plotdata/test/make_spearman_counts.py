# Exact Spearman null counts for n 10 to 15 (run: python3 -I test/make_spearman_counts.py; about 1 min; needs gcc).
# Two methods independent of the engine's JavaScript dynamic program:
#   brute force over all n! orders (spearman_brute.c, Heap's algorithm) for n 10 to 12, with and without ties;
#   for n 13 to 15 without ties, a Python dynamic program on T = sum p(i) * i, run over values rather than
#   positions, with exact integers packed into one big integer per subset (S = 2 sum i^2 - 2 T), checked by
#   the total n!, the symmetry of S and the exact mean n(n^2-1)/6 and variance n^2 (n-1) (n+1)^2 / 36.
# Writes spearman-counts-refs.json: integer counts and the tail counts of each case; no floating point.
import json, os, random, subprocess, sys, tempfile
from fractions import Fraction
from math import factorial
here = os.path.dirname(os.path.abspath(__file__))
tmp = tempfile.mkdtemp()
exe = os.path.join(tmp, 'brute')
subprocess.run(['gcc', '-O2', '-o', exe, os.path.join(here, 'spearman_brute.c')], check=True)

def brute(a2, b2):  # doubled ranks -> {value: count}
    inp = f"{len(a2)}\n{' '.join(map(str, a2))}\n{' '.join(map(str, b2))}\n"
    out = subprocess.run([exe], input=inp, capture_output=True, text=True, check=True).stdout
    return {int(v): int(c) for v, c in (l.split() for l in out.splitlines())}

def dp_by_values(n):  # {S: count}, no ties; positions 1..n, values placed in increasing order
    B = 64  # bits per slot; counts < 15! < 2^41
    layer = {0: 1}  # mask of positions used -> polynomial in T, packed
    for v in range(1, n + 1):
        nxt = {}
        for mask, poly in layer.items():
            for i in range(1, n + 1):
                if mask >> (i - 1) & 1: continue
                m2 = mask | 1 << (i - 1)
                nxt[m2] = nxt.get(m2, 0) + (poly << (B * i * v))
        layer = nxt
    (poly,) = layer.values()
    sq, res, t, mask = sum(i * i for i in range(1, n + 1)), {}, 0, (1 << B) - 1
    while poly:
        c = poly & mask
        if c: res[2 * sq - 2 * t] = c
        poly >>= B; t += 1
    return res

def ranks2(v):  # doubled average ranks (integers)
    s = sorted(v); return [2 * s.index(x) + s.count(x) + 1 for x in v]  # first + last 1-based positions

def check_moments(n, c):
    tot = sum(c.values()); assert tot == factorial(n)
    M = (n ** 3 - n) // 3
    assert all(c.get(M - s) == k for s, k in c.items()), 'symmetry'
    mean = Fraction(sum(s * k for s, k in c.items()), tot)
    var = Fraction(sum(s * s * k for s, k in c.items()), tot) - mean ** 2
    assert mean == Fraction(n ** 3 - n, 6) and var == Fraction(n * n * (n - 1) * (n + 1) ** 2, 36), (n, mean, var)

tables = {}
for n in range(10, 16):
    if n <= 12:
        r = list(range(2, 2 * n + 1, 2)); c4 = brute(r, r); c = {s // 4: k for s, k in c4.items()}
        if n <= 11: assert c == dp_by_values(n), f'brute force and DP differ at n {n}'
    else:
        c = dp_by_values(n)
    check_moments(n, c); tables[n] = c
    print('n', n, 'checked', file=sys.stderr)

def tails(c, q): return sum(k for s, k in c.items() if s <= q), sum(k for s, k in c.items() if s >= q), sum(c.values())
rnd = random.Random(20261119)
cases = []
for n in range(10, 16):
    for kind in ('far', 'near-max', 'mid'):
        x = list(range(1, n + 1)); rnd.shuffle(x)
        rx = sorted(range(n), key=lambda i: x[i]); y = [0] * n
        if kind == 'far':  # one or two adjacent swaps from rho = 1: far tail
            order = list(range(1, n + 1)); order[2], order[3] = order[3], order[2]
        elif kind == 'near-max':  # reverse with one swap: rho near -1
            order = list(range(n, 0, -1)); order[0], order[1] = order[1], order[0]
        else:
            order = list(range(1, n + 1)); rnd.shuffle(order)
        for j, i in enumerate(rx): y[i] = order[j]
        q = sum((a - b) ** 2 for a, b in zip(x, y)); lo, up, tot = tails(tables[n], q)
        cases.append({'x': x, 'y': y, 'S': q, 'lower': lo, 'upper': up, 'total': tot})
tied = []
for i, n in enumerate([10, 10, 11, 11, 12, 12]):
    rnd2 = random.Random(700 + i)
    x = [rnd2.randint(1, n - 3) for _ in range(n)]; y = [rnd2.randint(1, n - 2) for _ in range(n)]
    if i == 5: x = [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]; y = [2 * v + 1 for v in x]  # rho = 1 with ties
    if i == 4: y = [-v for v in x]  # rho = -1 with ties
    a2, b2 = ranks2(x), ranks2(y); c = brute(a2, b2)
    q = sum((a - b) ** 2 for a, b in zip(a2, b2)); lo, up, tot = tails(c, q)
    assert tot == factorial(n)
    tied.append({'x': x, 'y': y, 'S4': q, 'lower': lo, 'upper': up, 'total': tot})
json.dump({'method': 'brute force (C) n 10-12 and ties; Python DP over values n 13-15 with moment checks',
           'tables': {str(n): sorted(c.items()) for n, c in tables.items()}, 'cases': cases, 'tied': tied},
          open(os.path.join(here, 'spearman-counts-refs.json'), 'w'), separators=(',', ':'))
