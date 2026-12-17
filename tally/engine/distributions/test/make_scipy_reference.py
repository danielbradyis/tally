# Second reference: the same cases in SciPy. Development only. SciPy calls Boost.Math itself for
# most of these families, so it is not independent of the module; R is the independent third.
# Run: python3 test/make_scipy_reference.py   (reads cases.tsv, writes scipy_reference.tsv)
import os, warnings, scipy
from scipy import stats as st
warnings.simplefilter("ignore")
D = {"norm": lambda a: st.norm(), "t": lambda a: st.t(a[0]), "f": lambda a: st.f(a[0], a[1]),
     "chi2": lambda a: st.chi2(a[0]), "beta": lambda a: st.beta(a[0], a[1]),
     "gamma": lambda a: st.gamma(a[0], scale=a[1]), "nct": lambda a: st.nct(a[0], a[1]),
     "ncchi2": lambda a: st.ncx2(a[0], a[1]) if a[1] > 0 else st.chi2(a[0]),
     "ncf": lambda a: st.ncf(a[0], a[1], a[2]), "binom": lambda a: st.binom(a[0], a[1]),
     "pois": lambda a: st.poisson(a[0]), "nbinom": lambda a: st.nbinom(a[0], a[1]),
     "hyper": lambda a: st.hypergeom(a[2], a[0], a[1])}
K = {"cdf": "cdf", "sf": "sf", "quantile": "ppf", "isf": "isf"}
here = os.path.dirname(os.path.abspath(__file__))
out = ["# SciPy " + scipy.__version__]
for line in open(os.path.join(here, "cases.tsv")):
    fn, *a = line.split("\t")
    fam, kind = fn.split("_")
    a = [float(v) for v in a]
    out.append("%.17g" % getattr(D[fam](a[1:]), K[kind])(a[0]))
open(os.path.join(here, "scipy_reference.tsv"), "w").write("\n".join(out) + "\n")
print(len(out) - 1, "values written")
