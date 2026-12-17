import numpy as np
from scipy.stats import norm
from scipy import integrate
# --- Kappa: Donner & Eliasziw (1992) goodness-of-fit, 1 df, noncentrality n*sum((P1-P0)^2/P0)
def cells(k,p):
    q=1-p; return np.array([p*p+p*q*k, 2*p*q*(1-k), q*q+p*q*k])
def kn(k0,k1,p,sides=2,a=.05,pw=.8):
    P0,P1=cells(k0,p),cells(k1,p); S=((P1-P0)**2/P0).sum()
    za=norm.ppf(1-a/sides); zb=norm.ppf(pw); return (za+zb)**2/S
for args in [(0.4,0.6,0.5),(0.4,0.6,0.5,1),(0.4,0.6,0.2),(0,0.6,0.5)]:
    print('kappa',args, kn(*args))
# --- NPH: independent seeded simulation, own log-rank / FH code
lam=np.log(2); d=0.25; HR=0.5; A=1.0; T=2.0; eta=-np.log(0.9)/T
rng=np.random.default_rng(2026)
def draw(n):
    g=np.r_[np.zeros(n-n//2),np.ones(n//2)]
    E=rng.exponential(size=n)
    # cumulative hazard: lam*t up to d; then lam*d + lam*h*(t-d)
    h=np.where(g==1,HR,1.0)
    x=np.where(E<=lam*d, E/lam, d+(E-lam*d)/(lam*h))
    entry=rng.uniform(0,A,n); loss=rng.exponential(1/eta,n)
    c=np.minimum(loss,T-entry); t=np.minimum(x,c); ev=(x<=c)
    return t,ev,g
def wlr(t,ev,g,rho=0,gam=0):
    o=np.argsort(t,kind='stable'); t,ev,g=t[o],ev[o],g[o]
    n=len(t); ut,idx=np.unique(t,return_index=True)
    num=0;var=0;S=1.0
    Y=n; Y1=g.sum()
    ends=np.r_[idx[1:],n]
    for s,e in zip(idx,ends):
        dd=ev[s:e].sum(); d1=(ev[s:e]&(g[s:e]==1)).sum()
        if dd>0 and Y>1:
            w=S**rho*(1-S)**gam
            num+=w*(d1-dd*Y1/Y); var+=w*w*dd*(Y1/Y)*(1-Y1/Y)*(Y-dd)/(Y-1)
            S*=1-dd/Y
        Y-=e-s; Y1-=g[s:e].sum()
    return num/np.sqrt(var)
def power(n,reps=4000,**kw):
    z=norm.ppf(.975); return np.mean([abs(wlr(*draw(n),**kw))>z for _ in range(reps)])
for n,kw in [(260,{}),(240,{}),(280,{}),(204,{'gam':1})]:
    p=power(n,**kw); print('nph sim n',n,kw,p,'mcse',np.sqrt(p*(1-p)/4000))
# Schoenfeld-type local drift (events-weighted log HR), independent of Lakatos
def Sg(t,h): return np.exp(-lam*t) if t<=d else np.exp(-lam*d-lam*h*(t-d))
def haz(t,h): return lam*(1 if t<=d else h)
G=lambda t: np.exp(-eta*t)*min(1,max(0,(T-t)/A))
def dens(t,h): return Sg(t,h)*haz(t,h)*G(t)
D=sum(0.5*integrate.quad(dens,0,T,args=(h,),points=[d,1])[0] for h in (1,HR))
num=0.25*np.log(HR)*0.5*integrate.quad(dens,d,T,args=(HR,),points=[1])[0]*0  # placeholder
# drift per sqrt(n): sum over events of r0 r1 log HR(t) with r's from at-risk shares
def integrand(t):
    y0=0.5*Sg(t,1)*G(t); y1=0.5*Sg(t,HR)*G(t); p1=y1/(y0+y1)
    dd=y0*haz(t,1)+y1*haz(t,HR); lhr=0 if t<=d else np.log(HR)
    return dd*p1*(1-p1)*lhr, dd*p1*(1-p1)
m=integrate.quad(lambda t: integrand(t)[0],0,T,points=[d,1],limit=200)[0]
v=integrate.quad(lambda t: integrand(t)[1],0,T,points=[d,1],limit=200)[0]
nS=(norm.ppf(.975)+norm.ppf(.8))**2*v/m**2
print('Schoenfeld-type n',nS,'event share',D)
