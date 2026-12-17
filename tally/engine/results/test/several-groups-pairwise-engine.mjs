import { loadPower } from '../../power/power.mjs';
const P = await loadPower();
const show=(l,r)=>console.log(l, JSON.stringify(r));
show('tN d.5 a.05', P.tN({design:'two-sample',d:0.5,power:0.8,alpha:0.05,sides:2}));
show('tN d.5 a.05/3', P.tN({design:'two-sample',d:0.5,power:0.8,alpha:0.05/3,sides:2}));
show('tN d.5 a.05/2', P.tN({design:'two-sample',d:0.5,power:0.8,alpha:0.025,sides:2}));
show('anovaN k3 f.25', P.anovaN({k:3,f:0.25,power:0.8}));
// f implied by d=0.5 between extremes, middle at centre: f = d/sqrt(6)*... compute via means
show('anovaN means 0,.25,.5', P.anovaN({means:[0,0.25,0.5],sd:1,power:0.8}));
show('anovaN means 0,0,.5', P.anovaN({means:[0,0,0.5],sd:1,power:0.8}));
show('eachControlN d[.5,.5]', P.eachControlN({d:[0.5,0.5],power:0.8}));
show('anovaPower k3 n64 f.25', P.anovaPower({k:3,n:64,f:0.25}));
for (const n of [64,86,90]) show('tPower n'+n+' a/3', P.tPower({design:'two-sample',d:0.5,n,alpha:0.05/3,sides:2}));
