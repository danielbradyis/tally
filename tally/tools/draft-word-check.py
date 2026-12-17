"""Runs the two word lists of tools/questions-walk.mjs over the JSON blocks in section 9 of a design draft.

Run from tally/:  python3 tools/draft-word-check.py "docs/design/<draft>.md"
Prints each hit; no hit lines means both lists are clean. MIT License, Copyright (c) 2026 Daniel Brady.
"""
import re,json,sys
s=open(sys.argv[1],encoding='utf-8').read()
sec=s[s.index('## 9.'):]
blocks=re.findall(r'```(?:json)?\n(.*?)```',sec,re.S)
print('code blocks in section 9:',len(blocks),[len(b) for b in blocks])
A=re.compile(r'\b(group|groups|control|unit|compare|comparing|comparison|sample size|variable|factor|design|hypothesis|test|statistic|normal|significan|outcome)\b',re.I)
B=re.compile(r'\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis)\b',re.I)
def strings(o,path=''):
    if isinstance(o,dict):
        for k,v in o.items(): yield from strings(v,path+'/'+k)
    elif isinstance(o,list):
        for i,v in enumerate(o): yield from strings(v,path+'[%d]'%i)
    elif isinstance(o,str): yield path,o
SKIP=re.compile(r'/(id|when|goto|type|section|c|kind|unit_from|options|p|f|fv|key|name)$')
for n,b in enumerate(blocks):
    try: d=json.loads(b)
    except Exception as e:
        print('block',n,'does not parse as JSON:',e); 
        for m in list(A.finditer(b))+list(B.finditer(b)): print('  raw hit',m.group(0),repr(b[max(0,m.start()-60):m.end()+40]))
        continue
    print('block',n,'parses')
    for p,t in strings(d):
        if SKIP.search(p): continue
        for R,name in((A,'opening list'),(B,'anywhere list')):
            for m in R.finditer(t): print(' ',name,'|',p,'|',m.group(0),'|',t[max(0,m.start()-50):m.end()+40])
