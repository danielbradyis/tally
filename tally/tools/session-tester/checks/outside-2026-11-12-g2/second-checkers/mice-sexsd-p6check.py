import numpy as np, importlib.util
spec=importlib.util.spec_from_file_location('pw','power.py')
src=open('power.py').read().split("def held")[0]
exec(src)
vM=2*20/(1+1.73**2); F,M=np.sqrt(1.73**2*vM),np.sqrt(vM)
print('2F/3M per side null [pooled, persex, cell]',sim(F,M,2,3,eff=0))
print('3F/4M per side null',sim(F,M,3,4,eff=0))
print('4F/3M per side null',sim(F,M,4,3,eff=0))
