import numpy as np
from scipy import stats
R=100000
rng=np.random.default_rng(20261112)
def sim(sdF,sdM,nF,nM,eff=6.0,sexoff=np.sqrt(5),R=R):
    # cells: A-F, A-M, B-F, B-M ; values rounded to 2 dp
    def cell(n,sd,mu): return np.round(mu+sd*rng.standard_normal((R,n)),2)
    AF=cell(nF,sdF,25-sexoff); AM=cell(nM,sdM,25+sexoff)
    BF=cell(nF,sdF,25-sexoff+eff); BM=cell(nM,sdM,25+sexoff+eff)
    m=[c.mean(1) for c in (AF,AM,BF,BM)]; ss=[((c-c.mean(1,keepdims=True))**2).sum(1) for c in (AF,AM,BF,BM)]
    est=((m[2]-m[0])+(m[3]-m[1]))/2
    # pooled
    dfp=2*nF+2*nM-4; s2=sum(ss)/dfp
    se=np.sqrt(s2*(2/nF+2/nM))/2
    pp=2*stats.t.sf(abs(est/se),dfp)
    # per-sex spread (pooled within sex over sides), Welch-Satterthwaite
    vF=(ss[0]+ss[2])/(2*nF-2); vM=(ss[1]+ss[3])/(2*nM-2)
    aF=vF*2/nF/4; aM=vM*2/nM/4
    sew=np.sqrt(aF+aM); dfw=(aF+aM)**2/(aF**2/(2*nF-2)+aM**2/(2*nM-2))
    pw=2*stats.t.sf(abs(est/sew),dfw)
    # four separate cell variances, Welch
    v=[s/(n-1) for s,n in zip(ss,(nF,nM,nF,nM))]; ns=(nF,nM,nF,nM)
    a=[vi/ni/4 for vi,ni in zip(v,ns)]
    se4=np.sqrt(sum(a)); df4=sum(a)**2/sum(ai**2/(ni-1) for ai,ni in zip(a,ns))
    p4=2*stats.t.sf(abs(est/se4),df4)
    return [(p<0.05).mean()*100 for p in (pp,pw,p4)]
def held(ratio,resvar=20.0):
    vM=2*resvar/(1+ratio**2); return np.sqrt(ratio**2*vM),np.sqrt(vM)
def show(lab,tally,sdF,sdM,nF=6,nM=6,eff=6.0):
    r=sim(sdF,sdM,nF,nM,eff); se=np.sqrt(tally/100*(1-tally/100)/1000)*100
    print(f'{lab:55s} Tally {tally:5.1f} | pooled {r[0]:5.1f} persexWelch {r[1]:5.1f} cellWelch {r[2]:5.1f} (sdF {sdF:.3f} sdM {sdM:.3f})')
F,M=held(1.73); print('held 1.73',F,M)
show('P1 held 1.73',86.6,F,M)
show('P2 null held 1.73',4.1,F,M,eff=0)
show('P6 null (pooled column is the figure)',4.4,F,M,eff=0)
F2,M2=held(1.73,25*0.75**2*0.8); show('P3 SD 3.75',98.6,F2,M2)
F2,M2=held(1.73,25*1.5**2*0.8); show('P3 SD 7.5',53.6,F2,M2)
F2,M2=held(1.73,25); print('P4 share 0'); show('P4 share 0 (offset 0)',77.9,F2,M2) if False else None
r=sim(*held(1.73,25),6,6,sexoff=0); print('P4 share0 Tally 77.9',r)
r=sim(*held(1.73,15),6,6,sexoff=np.sqrt(10)); print('P4 share0.4 Tally 94.8',r)
show('P5 alike',87.4,*held(1.0))
show('P5 held 1.44',86.9,*held(1.44))
print('--- P5 raised, literal (males SD 5)')
show('P5 raised 1.44 literal',69.9,7.2,5.0)
show('P5 raised 1.73 literal',59.1,8.65,5.0)
print('--- P5 raised, males at residual SD sqrt(20)')
s=np.sqrt(20); show('P5 raised 1.44 resid',69.9,1.44*s,s); show('P5 raised 1.73 resid',59.1,1.73*s,s)
print('--- P7 literal: residual SDs 6.12191/3.53868')
for lab,t,nF,nM in [('n10 6F4M',82.3,6,4),('n9 6F3M',76.4,6,3),('n9 5F4M',76.4,5,4),('n12 8F4M',89.3,8,4),('n12 7F5M',89.3,7,5)]:
    show('P7 lit '+lab,t,6.12191,3.53868,nF,nM)
print('--- P7 sex share removed: 5.4756/3.1651')
F,M=held(1.73)
for lab,t,nF,nM in [('n10 6F4M',82.3,6,4),('n9 6F3M',76.4,6,3),('n9 5F4M',76.4,5,4),('n12 8F4M',89.3,8,4),('n12 7F5M',89.3,7,5)]:
    show('P7 rem '+lab,t,F,M,nF,nM)
