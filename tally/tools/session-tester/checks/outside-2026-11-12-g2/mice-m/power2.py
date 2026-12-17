import numpy as np
from scipy import stats
exec(open('power.py').read().split("\nR=20000")[0])
for s in [11,12,13,14,15]:
    print('P4 100k seed',s, sim(R=100000,sd=0.6*sdU,seed=s))
print('P6 0.9', sim(R=100000,rho=0.9,seed=3))
print('P8 4', sim(R=100000,eff=4,seed=3))
za,zb=stats.norm.ppf(.583),stats.norm.ppf(.827)
print('Tally P9 from its own points',1.5+0.5*(stats.norm.ppf(.8)-za)/(zb-za))
# P2 null with 100k
print('P2', sim(R=100000,eff=0,seed=5))
