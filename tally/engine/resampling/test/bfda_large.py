"""Large-t references for bfda.mjs: log BF10 of the JZS two-sample t by a 40-digit mpmath integral
(Rouder et al. 2009 eq. 1, r = sqrt(2)/2), at the points of refs-bfda.json 'large'. Run in test/."""
import json, mpmath as mp
mp.mp.dps = 40
def lbf(t, n, r=mp.sqrt(2) / 2):
    nu = 2 * n - 2; ne = mp.mpf(n) / 2; q = mp.mpf(t) ** 2 / nu
    f = lambda g: (1 + ne * g * r * r) ** -0.5 * (1 + q / (1 + ne * g * r * r)) ** (-(nu + 1) / mp.mpf(2)) * g ** -1.5 * mp.e ** (-1 / (2 * g)) / mp.sqrt(2 * mp.pi)
    I = mp.quad(f, [0, 1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e10, mp.inf])
    return float(mp.log(I) + (nu + 1) / mp.mpf(2) * mp.log(1 + q))
d = json.load(open("refs-bfda.json"))
for g in d["large"]: g["logbf10_mpmath"] = lbf(g["t"], g["n"])
d["made_by"] += "; large: also mpmath " + mp.__version__ + " 40 digits (test/bfda_large.py)"
json.dump(d, open("refs-bfda.json", "w"), indent=1)
