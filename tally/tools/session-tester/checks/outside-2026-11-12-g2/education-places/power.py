# Own simulation: 6 schools (3 per side) of 4 pupils, sexes alternating F,M (2+2 per school).
# Total SD s; sex share q of variance: males +2*sqrt(q)*s above females (sex variance q*s^2);
# remaining (1-q)s^2 split: holder share icc, residual (1-icc). Effect delta on side B.
# Values rounded to 2 dp; one value per school = mean of sex means; Welch t, two-sided.
import numpy as np
from scipy import stats
from statsmodels.stats.power import TTestIndPower
R=40000
rng=np.random.default_rng(20261112)
Zh=rng.standard_normal((R,6)); Ze=rng.standard_normal((R,6,4))  # common random numbers
sex=np.array([0,1,0,1])
def power(delta=6,s=5,icc=0.05,q=0.2,alpha=0.05):
    rem=(1-q)*s*s
    y=25+np.sqrt(icc*rem)*Zh[:,:,None]+np.sqrt((1-icc)*rem)*Ze+2*np.sqrt(q)*s*sex[None,None,:]
    y[:,3:,:]+=delta
    y=np.round(y,2)
    m=(y[:,:,sex==0].mean(2)+y[:,:,sex==1].mean(2))/2
    p=stats.ttest_ind(m[:,3:],m[:,:3],axis=1,equal_var=False).pvalue
    pw=(p<alpha).mean(); return pw, np.sqrt(pw*(1-pw)/R)
out={}
out['P1']=power()
out['P2']=power(delta=0)
out['P3 3.75']=power(s=3.75); out['P3 7.5']=power(s=7.5)
out['P4 0.01']=power(icc=0.01); out['P4 0.2']=power(icc=0.2)
out['P5 0']=power(q=0); out['P5 0.4']=power(q=0.4)
curve={}
for dl in [1.5,3,4.5,6,7.5,9,12]:
    curve[dl]=power(delta=dl); out[f'P6 {dl}']=curve[dl]
for k,v in out.items(): print(k, f'{100*v[0]:.1f}% (SE {100*v[1]:.2f})')
# P7 probit interpolation between 7.5 and 9
from scipy.stats import norm
p1,p2=curve[7.5][0],curve[9][0]
x=7.5+(norm.ppf(0.8)-norm.ppf(p1))/(norm.ppf(p2)-norm.ppf(p1))*1.5
print('P7 probit', x)
# finer: bisection by simulation
lo,hi=7.5,9
for _ in range(12):
    mid=(lo+hi)/2
    if power(delta=mid)[0]<0.8: lo=mid
    else: hi=mid
print('P7 bisection', (lo+hi)/2)
# formula check: school-mean SD (no rounding) = sqrt(icc*rem + (1-icc)*rem/4) after sex removal
def fpow(delta=6,s=5,icc=0.05,q=0.2):
    rem=(1-q)*s*s; sd=np.sqrt(icc*rem+(1-icc)*rem/4)
    return TTestIndPower().power(delta/sd,3,0.05,ratio=1)
print('formula (Student, equal var) P1', fpow(), 'P2', fpow(0))
