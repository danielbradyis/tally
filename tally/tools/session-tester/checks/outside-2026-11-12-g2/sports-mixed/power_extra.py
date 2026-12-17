import numpy as np
from scipy import stats
exec(open('power.py').read().split("se=lambda")[0])
from statsmodels.stats.power import TTestIndPower
# reference: holder-mean var = 4 + 16*(1/2+1)/4 = 10 for both team compositions
es=6/np.sqrt(10); print('Student nct df6 power', TTestIndPower().power(es,4,0.05))
print('P1 at 200000 runs', power(R=200000,seed=11))
b=[power(R=1000,seed=s) for s in range(200)]; print('1000-run batches: mean %.3f sd %.3f max %.3f'%(np.mean(b),np.std(b),np.max(b)))
