"""Exact null distribution of Spearman's S = sum (i - pi(i))^2 for n = 3 to 20 (job O, 11 November 2026).

Counts every permutation of 1..n by S with whole-number dynamic programming over the subsets of values used
(int64 is exact: 20! < 2^63), then writes the lower tail P(S <= 2k) for 2k up to half the range (the distribution
is symmetric about (n^3 - n)/6) into source/web/stats.js between the spearman-table markers, 12 significant digits.
Checks: every count total is n!; n = 3 to 10 against full enumeration of the permutations.
Run from tally/:  python -I tests/random/spearman_table.py   (about a minute; needs numpy)
MIT License, Copyright (c) 2026 Daniel Brady.
"""
import itertools, math, os, re
from fractions import Fraction
import numpy as np

N_MAX = 20
HERE = os.path.dirname(os.path.abspath(__file__))
STATS = os.path.join(HERE, '..', '..', 'source', 'web', 'stats.js')


def counts(n):
    m = n * (n * n - 1) // 3 + 1
    cur = {0: np.zeros(m, np.int64)}
    cur[0][0] = 1
    for i in range(n):
        nxt = {}
        for mask, arr in cur.items():
            for j in range(n):
                if mask >> j & 1:
                    continue
                d = (i - j) ** 2
                a = nxt.get(mask | 1 << j)
                if a is None:
                    a = nxt[mask | 1 << j] = np.zeros(m, np.int64)
                a[d:] += arr[:m - d]
        cur = nxt
    c = next(iter(cur.values()))
    assert int(c.sum()) == math.factorial(n), n
    return [int(v) for v in c]


def enumerate_counts(n):
    m = n * (n * n - 1) // 3 + 1
    c = [0] * m
    for p in itertools.permutations(range(n)):
        c[sum((i - v) ** 2 for i, v in enumerate(p))] += 1
    return c


rows = []
for n in range(3, N_MAX + 1):
    c = counts(n)
    if n <= 10:
        assert c == enumerate_counts(n), f'enumeration disagrees at n = {n}'
    maxS = n * (n * n - 1) // 3
    assert all(c[s] == c[maxS - s] for s in range(maxS + 1)), 'not symmetric'
    assert all(c[s] == 0 for s in range(1, maxS + 1, 2)), 'odd S found'
    total, cum, tail = math.factorial(n), 0, []
    for s in range(0, maxS // 2 + 1):
        cum += c[s]
        if s % 2 == 0:
            tail.append('%.12g' % float(Fraction(cum, total)))
    rows.append(f'    {n}: [{",".join(tail)}]')
    print(n, len(tail), 'values')

block = '/* @@spearman-table begin (made by tests/random/spearman_table.py; do not edit by hand) */\n  const SPEARMAN_LOWER = {\n' + ',\n'.join(rows) + '\n  };\n  /* @@spearman-table end */'
src = open(STATS, encoding='utf8').read()
new, k = re.subn(r'/\* @@spearman-table begin.*?@@spearman-table end \*/', lambda _: block, src, flags=re.S)
assert k == 1, 'markers not found in stats.js'
open(STATS, 'w', encoding='utf8').write(new)
print('written', len(block), 'characters')
