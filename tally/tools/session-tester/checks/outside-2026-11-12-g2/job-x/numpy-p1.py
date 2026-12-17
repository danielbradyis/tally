import sys; sys.path.insert(0, '../second-checkers')
from importlib import import_module; sim = import_module("power-lean-sim"); sex_design, mice, run = sim.sex_design, sim.mice, sim.run  # was: from sim import sex_design, mice, run
R = 200000
for name, c in {"education": dict(k=4, m=3, sd=5, h_share=0.25, sex_share=0.2), "education-places": dict(k=3, m=4, sd=5, h_share=0.05, sex_share=0.2), "sports-mixed": dict(k=4, m=3, sd=5, h_share=0.2, sex_share=0.2)}.items():
    print(name, round(run(sex_design, R, seed=2027, delta=6, **c) * 100, 2), flush=True)
print("mice-m", round(run(mice, R, seed=2027, k=6, m=4, delta=2, sd=2.45403, h_share=0.2, rho=0.5) * 100, 2), flush=True)
