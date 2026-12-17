import numpy as np, pandas as pd, io
A=[19,27,24,27,18,33,19,35,19,23,21,29]; B=[31,35,29,30,30,32,31,31,30,30,26,27]
for n,x in (("A",A),("B",B)):
    x=np.array(x,float)
    print(n,len(x),x.mean(),x.std(ddof=1),np.median(x),x.min(),x.max())
print("diff",np.mean(B)-np.mean(A))
