import numpy as np, importlib.util, sys
src=open('power.py').read().split("out={}")[0]
exec(src)
r=sim(eff=9,R=400000); print('+9 400k',r)
r=sim(eff=0,method='pool',nF=(2,2),nM=(3,3),R=200000); print('pooled null 2F3M per side',r)
r=sim(eff=0,method='pool',nF=(4,4),nM=(3,3),R=200000); print('pooled null 4F3M',r)
r=sim(eff=0,method='pool',nF=(3,3),nM=(4,4),R=200000); print('pooled null 3F4M',r)
r=sim(eff=0,method='sep',nF=(2,2),nM=(3,3),R=200000); print('sep null 2F3M',r)
