# Spread of P7 and of P1 across independent blocks of 1000 studies (as Tally runs)
import numpy as np
from scipy import stats
from scipy.stats import norm
rng=np.random.default_rng(7)
sex=np.arange(24)%2; cls=np.repeat(np.arange(8),3); side=(cls>=4)
def block(R=1000):
    Zu=rng.standard_normal((R,8)); Ze=rng.standard_normal((R,24)); res={}
    for eff in (6,7.5,9):
        y=np.round(25+eff*side+2*np.sqrt(.2)*5*sex+np.sqrt(5)*Zu[:,cls]+np.sqrt(15)*Ze,2)
        m=np.stack([(y[:,np.where((cls==c)&(sex==0))[0]].mean(1)+y[:,np.where((cls==c)&(sex==1))[0]].mean(1))/2 for c in range(8)],1)
        res[eff]=(stats.ttest_ind(m[:,4:],m[:,:4],axis=1,equal_var=False).pvalue<.05).mean()
    z0,z1=norm.ppf(res[7.5]),norm.ppf(res[9])
    return res[6],7.5+(norm.ppf(.8)-z0)*1.5/(z1-z0)
B=np.array([block() for _ in range(300)])
print('P1 blocks mean %.3f sd %.3f; share >=0.567: %.3f'%(B[:,0].mean(),B[:,0].std(),(B[:,0]>=0.567).mean()))
print('P7 blocks mean %.2f sd %.2f; share <=7.92: %.3f'%(B[:,1].mean(),B[:,1].std(),(B[:,1]<=7.92).mean()))
