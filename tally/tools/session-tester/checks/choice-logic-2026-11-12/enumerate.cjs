const vm=require('vm'),fs=require('fs');const root=require('path').resolve(__dirname,'..','..')+'/';
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(root+'choice.js','utf8'),ctx);const C=ctx.TrialChoice;
const W={subjects:'mice',subject:'mouse',holder:'cage',holders:'cages'};
const G={differs:['yes','no','nd'],kind:['number','count','score','yesno','category','time','ask'],cross:['one','both','nd'],amounts:['one','amounts','others','nd'],
 sexQ:[undefined,'yes','allow','ns'],second:['no','yes'],wc:[['end'],['startend'],['weekly','last'],['weekly','speed'],['weekly','ns']],
 holders:[null,{shared:true,perSide:1,per:4},{shared:true,perSide:4,per:4}],sexApart:[true,false],blocks:[[],[{col:'delivery',label:'the delivery'}]],
 tied:[[],[{col:'room',label:'the room'}],[{col:'',label:'the time of day'}],[{col:'room',label:'the room',levels:[3,3]}],[{col:'room',label:'the room',levels:[1,3]}],[{col:'room',label:'the room',levels:[1,2],shared:1}],[{col:'',label:'the lot',nested:true}],
  [{col:'room',label:'the room',levels:[3,3]},{col:'measured by',label:'the person'}],[{col:'room',label:'the room',levels:[3,3]},{col:'',label:'the lot',nested:true}]]};
const keys=Object.keys(G);const out=new Map();const viol={};let n=0;
const V=(name,f,r)=>{(viol[name]=viol[name]||{n:0,ex:[]}).n++;if(viol[name].ex.length<4)viol[name].ex.push(JSON.stringify(f,(k,v)=>k==='words'?undefined:v)+' => '+r.label+' / '+r.id);};
function rec(i,f){if(i<keys.length){for(const v of G[keys[i]])rec(i+1,{...f,[keys[i]]:v});return;}
 const ff={...f,when:f.wc[0],course:f.wc[1],words:W};delete ff.wc; if(!ff.holders)ff.holders={shared:false};
 let r;try{r=C.choose(JSON.parse(JSON.stringify(ff)));}catch(e){V('THROWS',ff,{label:String(e)});return;} n++;
 const T=C.tiedOf(ff),cross=ff.cross==='both',key=(r.id||'NONE')+' | '+r.label;out.set(key,(out.get(key)||0)+1);
 if(ff.differs!=='yes'){if(r.id)V('test without anything given',ff,r);return;}
 const two=!cross&&(ff.sexQ==='yes'||ff.second==='yes');
 // safety 1: a one-level-a-side tie with nothing shared never gets a test
 if(T.some(t=>t.how==='none')&&r.id)V('S1 tied none but a test',ff,r);
 if(cross&&T.some(t=>t.how!=='nested')&&T.length&&r.id)V('S1b crossover with a tie but a test',ff,r);
 // safety 2: shared holders: test only on one value per holder, and only with 2+ a side (unless a tied unit replaces the holder)
 const unit=T.filter(t=>t.how==='unit').length&&!cross;
 // engine wiring 2 (19 November 2026): a model with the holder as its cluster (r.cluster: vialfrailty, clusteredcat, icluster,
 // coxinteraction) keeps the holder as the unit of its variance, so it may take the subjects' rows
 if(ff.holders.shared&&r.id&&!r.summary&&!r.cluster)V('S2 shared holders but test on subjects',ff,r);
 if(ff.holders.shared&&ff.holders.perSide<2&&r.id&&!unit)V('S2b fewer than 2 holders a side but a test',ff,r);
 if(unit&&r.id&&!r.summary&&!r.cluster)V('S2c tied unit but test on subjects',ff,r);
 // safety 3: shared-level tie: test only as a term of the additive model
 T.filter(t=>t.how==='block').forEach(t=>{if(r.id&&!(r.id==='additive'&&r.blocks.some(b=>b.col===t.col)))V('S3 shared-level tie, test without the term',ff,r);});
 // consistency: cautions against the test chosen
 const c=(r.cautions||[]).join(' ');
 if(r.id==='twoway'&&/is not tested: for a yes or no/.test(c))V('X1 caution says second thing not tested, test is two-way',ff,r);
 if(r.id&&/ignores (it|them)/.test(c)&&r.id==='additive')V('X2 says ignored but additive',ff,r);
 if(r.id&&!['nbthreeway','ordinal3','logit3','cox3'].includes(r.id)&&ff.sexQ==='yes'&&ff.second==='yes'&&!cross)V('X3 three things varied (given, sex, second) get a test',ff,r);
 if(r.id==='twoway'&&r.summary&&ff.sexQ==='yes'&&!ff.sexApart)V('X4 two-way by sex on holder values, both sexes in a holder',ff,r);
 if(r.id&&(ff.sexQ==='allow'||ff.sexQ==='ns')&&!cross&&!two&&ff.kind==='number'&&!(r.coverage||[]).includes('C32')&&!r.sexWithin)V('X5 sex to be allowed for, number, but no C32',ff,r);
 if(r.id&&ff.blocks.length&&!cross&&!two&&ff.kind==='number'&&r.id!=='additive')V('X6 block, number, not additive',ff,r);
 // job J built how fast it changes (C40, one slope each, then the usual test), so speed is left out of X7 and X8 checks the label
 if(r.id&&(ff.when!=='end')&&ff.course!=='speed'&&!cross&&!two&&ff.kind==='number'&&!r.start)V('X7 start value, number, no C35',ff,r);
 // 19 November 2026: a time until an event takes no course answer (readings over time are its checks), so it is left out
 if(r.id&&ff.course==='speed'&&!cross&&ff.kind!=='time'&&!/C40/.test(r.label))V('X8 speed asked, a test, but not C40',ff,r);
 if(r.id&&ff.cross==='nd')(viol.N1=viol.N1||{n:0,ex:[]}).n++;
 if(!r.id&&!r.unsupported)V('X9 no test and no reason',ff,r);
 if(r.id&&r.unsupported)V('X10 test and a refusal text',ff,r);
 if(r.describe&&!/tied/.test(r.label))V('X11',ff,r);
 // job W: no text of the choice says undefined or NaN (a removed summary text left 'undefined' in the reason)
 if(/undefined|NaN|\[object/.test([r.why,r.name,r.unsupported,r.label].concat(r.cautions||[],r.assumed||[]).join(' ')))V('X12 undefined or NaN in a text',ff,r);
}
rec(0,{});
console.log('combinations',n);console.log([...out.entries()].sort().map(([k,v])=>v+'\t'+k).join('\n'));
for(const[k,v]of Object.entries(viol))console.log('\n## '+k+': '+v.n+'\n'+v.ex.join('\n'));
