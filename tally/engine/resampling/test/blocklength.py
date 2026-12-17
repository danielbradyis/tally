import json, numpy as np, arch
from arch.bootstrap import optimal_block_length
rng = np.random.default_rng(20261119)
cases = []
for name, n, phi in [("ar0.5_n200",200,0.5),("ar0.8_n500",500,0.8),("ar0.2_n100",100,0.2),("white_n300",300,0.0),("ar0.95_n1000",1000,0.95),("ma_n150",150,None)]:
    e = rng.standard_normal(n+200)
    x = np.zeros(n+200)
    for i in range(1,n+200):
        x[i] = (phi*x[i-1] + e[i]) if phi is not None else e[i] + 0.7*e[i-1]
    x = np.round(x[200:], 10)
    b = optimal_block_length(x)
    cases.append({"name":name,"x":x.tolist(),"stationary":float(b["stationary"].iloc[0]),"circular":float(b["circular"].iloc[0])})
json.dump({"made_by":"Python arch "+arch.__version__+" optimal_block_length, numpy default_rng 20261119 (mkbl.py)","cases":cases}, open("test/refs-blocklength.json","w"))
for c in cases: print(c["name"], c["stationary"], c["circular"])
