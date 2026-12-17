import json,math,sys
sys.path.insert(0,'/home/user/Oscail/tally/engine/results/test')
import numpy as np, scipy, scipy.stats as st
from scipy.optimize import brentq
N=st.norm
def pw(n,delta,sd,a,typ):
    if typ=='two': df=2*n-2; ncp=delta/sd*math.sqrt(n/2)
    else: df=n-1; ncp=delta/sd*math.sqrt(n)
    q=st.t.ppf(1-a/2,df)
    lo=st.nct.cdf(-q,df,ncp)
    if not np.isfinite(lo): lo=0.0
    hi=st.nct.sf(q,df,ncp)
    if not np.isfinite(hi): hi=1.0 if ncp>q else 0.0
    return hi+lo
def solve_n(delta,sd,a,pwr,typ):
    return brentq(lambda n:pw(n,delta,sd,a,typ)-pwr,2.0001 if typ=='two' else 2.0001,500,xtol=1e-12,rtol=1e-14)
def solve_d(n,sd,a,pwr,typ):
    return brentq(lambda d:pw(n,d,sd,a,typ)-pwr,1e-9,1e3*sd,xtol=1e-13,rtol=1e-14)
cases={}
src=open('/home/user/Oscail/tally/engine/results/test/samplesize-cases.mjs').read()
import re,subprocess
js=subprocess.run(['node','-e',"import('/home/user/Oscail/tally/engine/results/test/samplesize-cases.mjs').then(m=>console.log(JSON.stringify(m.CASES)))"],capture_output=True,text=True).stdout
CASES=json.loads(js)
A=0.05
z=N.ppf
for name,p in CASES:
    k=p.get('k',1); P=k*(k-1)//2 if k>2 else 1; a=A/P; pwr=p['power']; d=p['design']; o={}
    rank=p.get('rank',False); f=0.864 if rank else 1
    if d in('groups','paired','holders','one'):
        if d=='groups': sd=p['sd'];typ='two'
        elif d=='paired': sd=p['sdDiff'];typ='one'
        elif d=='holders':
            m=p['m'];sd=p['sd']*math.sqrt((1+(m-1)*p['icc'])/m);typ='two'
        else: sd=p['sd'];typ='one'
        ne=solve_n(p['difference'],sd,a,pwr,typ); n=math.ceil(ne/f-1e-9)
        o['nExact']=ne/f
        if d=='groups': o.update(perGroup=n,total=n*k,totalSubjects=n*k)
        elif d=='paired': o.update(perGroup=n,total=n,totalSubjects=n)
        elif d=='one': o.update(perGroup=n,total=n,totalSubjects=n)
        else: o.update(perGroup=n,total=n*k,totalSubjects=n*k*m)
        o['curve']=[[i,solve_d(i*f,sd,a,pwr,typ)] for i in range(3,13)]
        o['notes']=f'alpha/P={a}; ncp t, two-sided both tails; sd used={sd}'+('; rank n/0.864' if rank else '')
    elif d=='proportions':
        p1,p2=p['p1'],p['p2'];pb=(p1+p2)/2
        n=((z(1-a/2)*math.sqrt(2*pb*(1-pb))+z(pwr)*math.sqrt(p1*(1-p1)+p2*(1-p2)))**2)/(p1-p2)**2
        nc=n/4*(1+math.sqrt(1+4/(n*abs(p1-p2))))**2
        # unpooled (power.prop.test form) via statsmodels-free formula
        nu=((z(1-a/2)*math.sqrt(2*pb*(1-pb))+z(pwr)*math.sqrt(p1*(1-p1)+p2*(1-p2))))  # placeholder
        def pp(nn):
            sdv=math.sqrt(p1*(1-p1)+p2*(1-p2))/math.sqrt(nn); 
            return st.norm.sf((z(1-a/2)*math.sqrt(2*pb*(1-pb))/math.sqrt(nn)-abs(p1-p2))/sdv) # approx
        # R's power.prop.test: pooled null sd, unpooled alt sd (same as FLP) -> actually identical
        g=math.ceil(nc-1e-9)
        o.update(perGroup=g,total=g*k,totalSubjects=g*k,uncorrectedN=n,uncorrectedCeil=math.ceil(n),notes=f'FLP 4.14 + Fleiss-Tytun-Ury CC; alpha/P={a}; power.prop.test form is the same (pooled null, unpooled alt) as R uses sqrt(p.q) null and sqrt(p1q1+p2q2) alt, so no difference expected; not run in R')
    elif d=='survival':
        c,t=p['controlDead'],p['treatedDead']
        hr=math.log(1-t)/math.log(1-c)
        D=4*(z(1-A/2)+z(pwr))**2/math.log(hr)**2
        Nx=D/((c+t)/2); g=math.ceil(Nx/2-1e-9)
        o.update(perGroup=g,total=2*g,totalSubjects=2*g,events=math.ceil(D-1e-9),eventsExact=D,HR=hr,notes='Schoenfeld 1983, 1:1, alpha=0.05')
    elif d=='correlation':
        r=p['r']
        nf=((z(1-A/2)+z(pwr))/math.atanh(r))**2+3
        # pwr.r.test: power with bias term; solve n
        def power(n):
            zz=math.atanh(r)+r/(2*(n-1)); s=1/math.sqrt(n-3)
            return st.norm.sf(z(1-A/2)-zz/s)+st.norm.cdf(-z(1-A/2)-zz/s)
        npwr=brentq(lambda n:power(n)-pwr,4.0001,1e5,xtol=1e-12)
        g=math.ceil(npwr-1e-9)
        o.update(perGroup=g,total=g,totalSubjects=g,nPwr=npwr,nFisherPlain=nf,nFisherPlainCeil=math.ceil(nf),notes='pwr.r.test formula reimplemented (Fisher z + r/(2(n-1)) bias), not R itself')
    cases[name]=o
tool=f'Python {sys.version.split()[0]}, scipy {scipy.__version__}, numpy {np.__version__}; R unavailable (apt: no r-base-core candidate). t designs: exact noncentral-t two-sided power (as power.t.test strict=TRUE), root solved by brentq. Not R itself.'
json.dump({'tool':tool,'cases':cases},open('/home/user/Oscail/tally/engine/results/test/samplesize-refs.json','w'),indent=1)
for k,v in cases.items(): print(k,v['perGroup'],v['total'],v['totalSubjects'])
