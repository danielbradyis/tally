# Own simulation of the design: 8 classes of 3 (4 per side), sexes alternate F,M through
# subjects in order of making; y = 25 + effect*B + dsex*male + u_class + e, rounded to 2 dp.
# Total SD s; sex share q of variance (dsex = 2*sqrt(q)*s, as 50/50 binary);
# remaining (1-q)s^2 split icc between class and (1-icc) within.
# Analysis: per class mean of each sex, plain mean of the two; Welch t, two-sided p<0.05.
import numpy as np
from scipy import stats
R=40000
rng=np.random.default_rng(20261112)
Z_u=rng.standard_normal((R,8)); Z_e=rng.standard_normal((R,24))  # common random numbers
sex=np.arange(24)%2  # 0 female, 1 male
cls=np.repeat(np.arange(8),3); side=(cls>=4).astype(float)
def power(eff=6,s=5,icc=0.25,q=0.2):
    ds=2*np.sqrt(q)*s; rem=(1-q)*s*s
    y=25+eff*side+ds*sex+np.sqrt(icc*rem)*Z_u[:,cls]+np.sqrt((1-icc)*rem)*Z_e
    y=np.round(y,2)
    m=np.empty((R,8))
    for c in range(8):
        idx=np.where(cls==c)[0]
        f=idx[sex[idx]==0]; mm=idx[sex[idx]==1]
        m[:,c]=(y[:,f].mean(1)+y[:,mm].mean(1))/2
    p=stats.ttest_ind(m[:,4:],m[:,:4],axis=1,equal_var=False).pvalue
    return (p<0.05).mean()
def show(lbl,pw,tally):
    se1=np.sqrt(pw*(1-pw)/R); se2=np.sqrt(tally*(1-tally)/1000)
    tol=3*np.sqrt(se1**2+se2**2)
    print(f"{lbl}: mine {100*pw:.1f}% Tally {100*tally:.1f}% diff {100*(pw-tally):+.1f} tol {100*tol:.1f} {'agree' if abs(pw-tally)<=tol else 'DISAGREE'}")
    return pw
show('P1',power(),0.567)
p2=show('P2',power(eff=0),0.046); print(' P2 Tally within 3SE(1000) of 5%:',abs(0.046-0.05)<=3*np.sqrt(.05*.95/1000),'; mine within 3SE:',abs(p2-0.05)<=3*np.sqrt(.05*.95/R))
show('P3 SD3.75',power(s=3.75),0.804); show('P3 SD7.5',power(s=7.5),0.286)
show('P4 0.05',power(icc=0.05),0.683); show('P4 0.6',power(icc=0.6),0.441)
show('P5 0',power(q=0),0.466); show('P5 0.4',power(q=0.4),0.691)
curve={}
for e,t in [(1.5,.071),(3,.171),(4.5,.358),(6,.567),(7.5,.759),(9,.885),(12,.985)]:
    curve[e]=show(f'P6 +{e}',power(eff=e),t)
from scipy.stats import norm
x0,x1=7.5,9; z0,z1=norm.ppf(curve[x0]),norm.ppf(curve[x1]); z=norm.ppf(0.8)
print('P7 mine (probit interp 7.5-9): %.2f'%(x0+(z-z0)*(x1-x0)/(z1-z0)))
from scipy.optimize import brentq
print('P7 by root-finding on simulation: %.2f'%brentq(lambda e: power(eff=e)-0.8,7.5,9,xtol=0.01))
# noncentral t check of P1 (Student approx on class means, df 6)
vm=5+15*3/8; se=np.sqrt(2*vm/4); nc=6/se; tc=stats.t.ppf(.975,6)
print('noncentral t (Student, df6) P1: %.3f'%(1-stats.nct.cdf(tc,6,nc)+stats.nct.cdf(-tc,6,nc)))
