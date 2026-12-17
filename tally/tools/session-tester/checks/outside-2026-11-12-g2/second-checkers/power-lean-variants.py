"""Try alternative readings of the sex-design prompts on every reported figure."""
import sys, numpy as np
from sim import sex_design, run
R = int(sys.argv[1]) if len(sys.argv) > 1 else 50000
base = {"education": dict(k=4, m=3, h=0.25), "education-places": dict(k=3, m=4, h=0.05),
        "sports-mixed": dict(k=4, m=3, h=0.2)}
# (label, delta, sd, h_share, sex_share, Tally %)
figs = {
 "education": [("P1",6,5,None,0.2,56.7),("P2",0,5,None,0.2,4.6),("P3 sd3.75",6,3.75,None,0.2,80.4),("P3 sd7.5",6,7.5,None,0.2,28.6),
   ("P4 h.05",6,5,0.05,0.2,68.3),("P4 h.6",6,5,0.6,0.2,44.1),("P5 s0",6,5,None,0,46.6),("P5 s.4",6,5,None,0.4,69.1),
   ("c1.5",1.5,5,None,0.2,7.1),("c3",3,5,None,0.2,17.1),("c4.5",4.5,5,None,0.2,35.8),("c7.5",7.5,5,None,0.2,75.9),("c9",9,5,None,0.2,88.5),("c12",12,5,None,0.2,98.5)],
 "education-places": [("P1",6,5,None,0.2,55.3),("P2",0,5,None,0.2,3.5),("P3 sd3.75",6,3.75,None,0.2,80.1),("P3 sd7.5",6,7.5,None,0.2,27.4),
   ("P4 h.01",6,5,0.01,0.2,58.9),("P4 h.2",6,5,0.2,0.2,41.6),("P5 s0",6,5,None,0,46.7),("P5 s.4",6,5,None,0.4,67.7),
   ("c1.5",1.5,5,None,0.2,6.6),("c3",3,5,None,0.2,16.4),("c4.5",4.5,5,None,0.2,34.0),("c7.5",7.5,5,None,0.2,74.1),("c9",9,5,None,0.2,86.6),("c12",12,5,None,0.2,96.9)],
 "sports-mixed": [("P1",6,5,None,0.2,60.3),("P2",0,5,None,0.2,4.5),("P3 sd3.75",6,3.75,None,0.2,82.4),("P3 sd7.5",6,7.5,None,0.2,30.0),
   ("P4 h.05",6,5,0.05,0.2,68.3),("P4 h.5",6,5,0.5,0.2,46.7),("P5 s0",6,5,None,0,49.5),("P5 s.4",6,5,None,0.4,71.6),
   ("c1.5",1.5,5,None,0.2,7.3),("c3",3,5,None,0.2,17.2),("c4.5",4.5,5,None,0.2,37.1),("c7.5",7.5,5,None,0.2,78.6),("c9",9,5,None,0.2,89.8),("c12",12,5,None,0.2,98.9)],
}
variants = {
 "main (sex first, alternate, sex-balanced value, Welch)": dict(),
 "plain holder mean": dict(holder_value="plain"),
 "Student t": dict(test="student"),
 "shares both of total": dict(split="parallel"),
 "holder share first": dict(split="holder_first"),
 "sexes random, sex-balanced value": dict(sexmode="random"),
 "no rounding": dict(round2=False),
}
if len(sys.argv) > 2: variants = {k: v for k, v in variants.items() if any(s in k for s in sys.argv[2:])}
for vn, kw in variants.items():
    print("###", vn)
    for f, lst in figs.items():
        b = base[f]; line = []; worst = 0; zs = []
        for lab, dl, sd, h, s, t in lst:
            p = run(sex_design, R, seed=7, k=b["k"], m=b["m"], delta=dl, sd=sd,
                    h_share=b["h"] if h is None else h, sex_share=s, **kw)*100
            z = (t-p)/np.sqrt(t*(100-t)/1000)
            zs.append(z); line.append(f"{lab}:{t}/{p:.1f}({z:+.1f})")
        print(f"  {f}: maxabs z {max(map(abs,zs)):.2f}, mean z {np.mean(zs):+.2f}")
        print("    " + "  ".join(line))
