import sys, numpy as np
from sim import mice, run
R = int(sys.argv[1]) if len(sys.argv) > 1 else 50000
figs = [("P1",2,2.45403,0.2,0.5,82.7),("P2",0,2.45403,0.2,0.5,5.9),("P3 sd1.897",2,1.89737,0.2,0.5,95.5),
        ("P4 sd0.776",2,0.776031,0.2,0.5,100.0),("P5 h.05",2,2.45403,0.05,0.5,78.2),("P5 h.5",2,2.45403,0.5,0.5,94.1),
        ("P6 r.2",2,2.45403,0.2,0.2,65.7),("P6 r.9",2,2.45403,0.2,0.9,99.9),
        ("c0.5",0.5,2.45403,0.2,0.5,11.1),("c1",1,2.45403,0.2,0.5,30.8),("c1.5",1.5,2.45403,0.2,0.5,58.3),
        ("c2.5",2.5,2.45403,0.2,0.5,94.4),("c3",3,2.45403,0.2,0.5,98.9),("c4",4,2.45403,0.2,0.5,100.0),
        ("P7 5 cages",2,2.45403,0.2,0.5,70.6)]
variants = {"main: cage effect shared start/end, rho within cage": dict(holder="shared", rho_scope="within"),
            "cage effects independent, rho within": dict(holder="indep", rho_scope="within"),
            "cage effects correlated rho, rho within": dict(holder="corr", rho_scope="within"),
            "cage shared, total corr = rho": dict(holder="shared", rho_scope="total"),
            "cage corr rho (total corr = rho)": dict(holder="corr", rho_scope="total")}
for vn, kw in variants.items():
    line = []; zs = []
    for lab, dl, sd, h, r, t in figs:
        k = 5 if "5 cages" in lab else 6
        try:
            p = run(mice, R, seed=5, k=k, m=4, delta=dl, sd=sd, h_share=h, rho=r, **kw)*100
        except Exception as e:
            line.append(f"{lab}:err"); continue
        se = np.sqrt(max(t*(100-t), 1)/1000) if "P7" not in lab else np.sqrt(t*(100-t)/10000)
        z = (t-p)/se; zs.append(z); line.append(f"{lab}:{t}/{p:.1f}({z:+.1f})")
    print("###", vn, f"maxabs z {max(map(abs,zs)):.2f} mean z {np.mean(zs):+.2f}")
    print("   " + "  ".join(line))
