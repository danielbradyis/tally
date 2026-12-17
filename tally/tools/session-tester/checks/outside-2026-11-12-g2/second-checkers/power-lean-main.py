import sys, numpy as np
from sim import sex_design, mice, run
R = int(sys.argv[1]) if len(sys.argv) > 1 else 200000
cfg = {
 "education":        dict(k=4, m=3, sd=5, h_share=0.25, sex_share=0.2,
                          tally={6:56.7, 1.5:7.1, 3:17.1, 4.5:35.8, 7.5:75.9, 9:88.5, 12:98.5}),
 "education-places": dict(k=3, m=4, sd=5, h_share=0.05, sex_share=0.2,
                          tally={6:55.3, 1.5:6.6, 3:16.4, 4.5:34.0, 7.5:74.1, 9:86.6, 12:96.9}),
 "sports-mixed":     dict(k=4, m=3, sd=5, h_share=0.2, sex_share=0.2,
                          tally={6:60.3, 1.5:7.3, 3:17.2, 4.5:37.1, 7.5:78.6, 9:89.8, 12:98.9}),
}
rows = []
for name, c in cfg.items():
    c = dict(c); tally = c.pop("tally")
    for dlt in sorted(tally):
        r = R if dlt == 6 else max(R//4, 50000)
        p = run(sex_design, r, seed=11, delta=dlt, **c)*100
        rows.append((name, dlt, tally[dlt], p, r))
mt = {2:82.7, 0.5:11.1, 1:30.8, 1.5:58.3, 2.5:94.4, 3:98.9, 4:100.0}
for dlt in sorted(mt):
    r = R if dlt == 2 else max(R//4, 50000)
    p = run(mice, r, seed=11, k=6, m=4, delta=dlt, sd=2.45403, h_share=0.2, rho=0.5)*100
    rows.append(("mice-m", dlt, mt[dlt], p, r))
p = run(mice, R//4, seed=11, k=6, m=4, delta=2, sd=0.776031, h_share=0.2, rho=0.5)*100
rows.append(("mice-m SD0.776", 2, 100.0, p, R//4))
p = run(mice, R//4, seed=11, k=6, m=4, delta=2, sd=1.89737, h_share=0.2, rho=0.5)*100
rows.append(("mice-m SD1.897", 2, 95.5, p, R//4))
print(f"{'file':18s} {'diff':>5s} {'Tally':>6s} {'mine':>7s} {'myMCSE':>6s} {'z(TallySE)':>10s}")
for n, d, t, m, r in rows:
    tse = np.sqrt(t*(100-t)/1000); mse = np.sqrt(m*(100-m)/r)
    print(f"{n:18s} {d:5g} {t:6.1f} {m:7.2f} {mse:6.2f} {((t-m)/tse if tse>0 else float("nan")):10.2f}")
