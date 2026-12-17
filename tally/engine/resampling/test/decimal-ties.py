# Reference for test/decimal-ties.test.mjs: exact permutation counts on the decimals as typed,
# by brute-force enumeration in Python fractions (no floating point). Writes refs-decimal-ties.json.
# Run: python3 test/decimal-ties.py
import itertools, json, random
from fractions import Fraction
from decimal import Decimal

rng = random.Random(20261119)
def dec(offset, a, k):  # the decimal string offset + a / 10^k
    return format(Decimal(offset) + Decimal(a).scaleb(-k), 'f')

def two_counts(x, y):
    X, Y = [Fraction(v) for v in x], [Fraction(v) for v in y]
    n, m, pool = len(X), len(Y), X + Y
    tot = sum(pool)
    def stat(s): return s / n - (tot - s) / m
    t = stat(sum(X)); c = {'two-sided': 0, 'greater': 0, 'less': 0}; total = 0
    for first in itertools.combinations(range(n + m), n):
        ts = stat(sum(pool[i] for i in first)); total += 1
        c['two-sided'] += abs(ts) >= abs(t); c['greater'] += ts >= t; c['less'] += ts <= t
    return total, c

def sign_counts(d):
    D = [Fraction(v) for v in d]; t = sum(D); c = {'two-sided': 0, 'greater': 0, 'less': 0}; total = 0
    for signs in itertools.product((1, -1), repeat=len(D)):
        ts = sum(s * v for s, v in zip(signs, D)); total += 1
        c['two-sided'] += abs(ts) >= abs(t); c['greater'] += ts >= t; c['less'] += ts <= t
    return total, c

cases = []
for e in range(3, 10):
    off = 10 ** e
    for k in range(1, 5):
        ax = [rng.randint(0, 12) for _ in range(6)]; ay = [rng.randint(0, 12) for _ in range(7)]
        x = [dec(off, a, k) for a in ax]; y = [dec(off, a, k) for a in ay]
        total, c = two_counts(x, y)
        cases.append({'id': f'two.1e{e}.k{k}', 'kind': 'two', 'x': x, 'y': y, 'total': total, 'counts': c})
        rx = [rng.randint(0, 6) for _ in range(10)]; ry = [rng.randint(0, 6) for _ in range(10)]
        px = [dec(off, a, k) for a in rx]; py = [dec(off, a, k) for a in ry]
        dd = [str(Fraction(a) - Fraction(b)) for a, b in zip(px, py)]
        total, c = sign_counts([Fraction(a) - Fraction(b) for a, b in zip(px, py)])
        cases.append({'id': f'pair.1e{e}.k{k}', 'kind': 'pair', 'x': px, 'y': py, 'total': total, 'counts': c})
        # the differences typed with the offset kept (d itself large): the signed sum, exact
        dz = [dec(off, a - 3, k) if i % 2 else dec(-off, 3 - a, k) for i, a in enumerate(rx)]
        total, c = sign_counts(dz)
        cases.append({'id': f'sign.1e{e}.k{k}', 'kind': 'sign', 'd': dz, 'total': total, 'counts': c})
# negative values and mixed places in one data set (smallest common k is the largest typed)
for i, (off, places) in enumerate([(-1000, (1, 3)), (-100000, (2, 4)), (0, (1, 4)), (1000000, (1, 2))]):
    def mixed(): return [format(Decimal(off) + Decimal(rng.randint(-40, 40)).scaleb(-places[j % 2]), 'f') for j in range(6)]
    x = mixed(); y = mixed()[:5] + [format(Decimal(off) + Decimal(rng.randint(-40, 40)).scaleb(-places[1]), 'f')]
    total, c = two_counts(x, y)
    cases.append({'id': f'mixed.two.{i}', 'kind': 'two', 'x': x, 'y': y, 'total': total, 'counts': c})
    d = [format(Decimal(rng.choice((-1, 1)) * rng.randint(0, 9)).scaleb(-places[j % 2]) + Decimal(off), 'f') for j in range(10)]
    total, c = sign_counts(d)
    cases.append({'id': f'mixed.sign.{i}', 'kind': 'sign', 'd': d, 'total': total, 'counts': c})
json.dump({'source': 'test/decimal-ties.py (Python fractions, brute force)', 'cases': cases},
          open(__file__.replace('decimal-ties.py', 'refs-decimal-ties.json'), 'w'), indent=0)
print(len(cases), 'cases')
