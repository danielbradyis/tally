# Noncentral t check the prompt names (variance SD^2 x (share + (1-share)/m)), for reference only
from scipy import stats; import math
def pw(k,m,icc,sd=5,eff=6):
    v=sd**2*(icc+(1-icc)/m); se=math.sqrt(2*v/k); df=2*k-2; nc=eff/se
    tc=stats.t.ppf(.975,df); return stats.nct.sf(tc,df,nc)+stats.nct.cdf(-tc,df,nc)
for lab,k,m,icc in (('P2',4,3,.05),('P3',6,2,.05),('P4',4,3,.01),('P5',4,3,.2),('P6 (12 a side, m=1)',12,1,0)):
    print(lab, round(100*pw(k,m,icc),2))
