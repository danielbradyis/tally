# Dev only. Second-tool check of d2 and d3 by mpmath quadrature (18 digits). Default n = 26 to 50, writes refs-d2d3-26-50.json;
# `python3 make_d2d3_mp.py 51 200` writes refs-d2d3-51-200.json (about 40 minutes on 4 cores).
# R = range of n standard normals, d2 = E[R], d3 = sd(R).
#   d2   = int (1 - Phi(x)^n - (1 - Phi(x))^n) dx
#   E[R^2] = n (n-1) int phi(x) int_{y>x} (y-x)^2 phi(y) (Phi(y)-Phi(x))^(n-2) dy dx
# Run: python3 make_d2d3_mp.py   (about 2 minutes on 4 cores)
import json
import mpmath as mp
from multiprocessing import Pool
mp.mp.dps = 18
phi = lambda x: mp.exp(-x * x / 2) / mp.sqrt(2 * mp.pi)
Phi = mp.ncdf

def one(n):
    d2 = mp.quad(lambda x: 1 - Phi(x) ** n - (1 - Phi(x)) ** n, [-12, -6, -3, 0, 3, 6, 12])
    inner = lambda x: phi(x) * mp.quad(lambda y: (y - x) ** 2 * phi(y) * (Phi(y) - Phi(x)) ** (n - 2), [x, x + 2, x + 4, x + 8, 14])
    e2 = n * (n - 1) * mp.quad(inner, [-12, -8, -6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 8, 12])
    return str(n), {"d2": float(d2), "d3": float(mp.sqrt(e2 - d2 ** 2))}

if __name__ == "__main__":
    import sys
    lo, hi = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (26, 50)
    with Pool() as p:
        out = dict(p.map(one, range(lo, hi + 1)))
    json.dump({"made_by": "mpmath " + mp.__version__, "tol": {"rel": 1e-10}, "values": out}, open(f"refs-d2d3-{lo}-{hi}.json", "w"), indent=1)
    print(out[str(lo)], out[str(hi)])
