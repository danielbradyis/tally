import numpy as np
from scipy import stats
R=40000
rng=np.random.default_rng(20261112)
def sim(eff=6, sd=5, share=0.2, ratio=1.73, nF=(6,6), nM=(6,6), resid=None, R=R, method='sep'):
    # resid: (sdF,sdM) override for within-sex residual SDs
    b=np.sqrt(share)*sd  # half-gap; males +b, females -b
    if resid is None:
        v=(1-share)*sd**2; vM=2*v/(1+ratio**2); sF,sM=ratio*np.sqrt(vM),np.sqrt(vM)
    else: sF,sM=resid
    cells={}
    for side,(f,m) in enumerate(zip(nF,nM)):
        for sex,n,s,mu in [('F',f,sF,-b),('M',m,sM,b)]:
            y=np.round(25+mu+eff*side+s*rng.standard_normal((R,n)),2)
            cells[(side,sex)]=y
    mean={k:v.mean(1) for k,v in cells.items()}
    ss={k:((v-v.mean(1,keepdims=True))**2).sum(1) for k,v in cells.items()}
    n={k:v.shape[1] for k,v in cells.items()}
    est=((mean[(1,'F')]-mean[(0,'F')])+(mean[(1,'M')]-mean[(0,'M')]))/2
    if method=='pool':
        df=sum(n.values())-4; s2=sum(ss.values())/df
        se=np.sqrt(s2*sum(1/x for x in n.values())/4)
    else:
        a={}
        for sex in 'FM':
            dfs=n[(0,sex)]+n[(1,sex)]-2; vs=(ss[(0,sex)]+ss[(1,sex)])/dfs
            a[sex]=(vs*(1/n[(0,sex)]+1/n[(1,sex)])/4, dfs)
        V=a['F'][0]+a['M'][0]; se=np.sqrt(V)
        df=V**2/(a['F'][0]**2/a['F'][1]+a['M'][0]**2/a['M'][1])
    p=2*stats.t.sf(np.abs(est/se),df)
    pw=(p<0.05).mean(); return pw, np.sqrt(pw*(1-pw)/R)
out={}
def show(k,r): out[k]=r; print(f'{k}: {100*r[0]:.1f}% (SE {100*r[1]:.2f})',flush=True)
show('P1 +6',sim())
show('P2 null',sim(eff=0))
show('P3 SD3.75',sim(sd=3.75)); show('P3 SD7.5',sim(sd=7.5))
show('P4 share0',sim(share=0)); show('P4 share0.4',sim(share=0.4))
show('P5 alike',sim(ratio=1)); show('P5 held1.44',sim(ratio=1.44))
r20=np.sqrt(20)
show('P5 raised1.44 (males resid sqrt20)',sim(resid=(1.44*r20,r20)))
show('P5 raised1.73 (males resid sqrt20)',sim(resid=(1.73*r20,r20)))
show('P5 raised1.44 (males resid 5)',sim(resid=(1.44*5,5)))
show('P5 raised1.73 (males resid 5)',sim(resid=(1.73*5,5)))
show('P6 pooled null',sim(eff=0,method='pool'))
show('P6 pooled +6 (info)',sim(method='pool'))
for lab,res in [('resid from 0.8 of variance',None),('resid 6.12191/3.53868',(6.12191,3.53868))]:
    show(f'P7 n10 6F4M {lab}',sim(nF=(6,6),nM=(4,4),resid=res))
    show(f'P7 n9 {lab} 6F3M',sim(nF=(6,6),nM=(3,3),resid=res))
    show(f'P7 n9 {lab} 5F4M',sim(nF=(5,5),nM=(4,4),resid=res))
    show(f'P7 n12 8F4M {lab}',sim(nF=(8,8),nM=(4,4),resid=res))
    show(f'P7 n12 7F5M {lab}',sim(nF=(7,7),nM=(5,5),resid=res))
curve={}
for e in [1.5,3,4.5,6,7.5,9,12]:
    curve[e]=sim(eff=e); show(f'P8 +{e}',curve[e])
z=lambda p: stats.norm.ppf(p)
p1,p2=curve[4.5][0],curve[6][0]
x=4.5+(z(.8)-z(p1))/(z(p2)-z(p1))*1.5
print('P9 crossing',x)
# finer: bisection-free check at 5.47
show('check +5.47',sim(eff=5.47))
