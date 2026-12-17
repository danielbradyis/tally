# refs-now (28 Nov 2026): helpers for the scripts in this folder. Each script runs an outside tool (R, SciPy, statsmodels) on
# stated data and writes ../<id>.json, a reference-case file the engine test (../../test/cases-by-hand.test.mjs) and the
# per-test report tool read. Reference answers only: none of this ships, and no package source is read or copied.
# Run in tally/: python3 engine/reference/cases-by-hand/make/<script>.py
import json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
TEST = 'engine/reference/test/cases-by-hand.test.mjs'
RESULTS = 'engine/results/index.mjs'

def r(code, **data):
    """Run R code; `data` values are given to R as variables; the code must end by setting `out` (a named list)."""
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, 'in.json'), 'w') as f: json.dump(data, f)
        script = ('suppressPackageStartupMessages(library(jsonlite))\n.d <- fromJSON("%s/in.json", simplifyVector = TRUE)\n'
                  'for (.n in names(.d)) assign(.n, .d[[.n]])\n%s\nwrite(toJSON(out, digits = NA, auto_unbox = TRUE), "%s/out.json")\n' % (d, code, d))
        p = subprocess.run(['Rscript', '--vanilla', '-e', script], capture_output=True, text=True)
        if p.returncode: sys.exit('R failed:\n' + p.stderr[-3000:])
        with open(os.path.join(d, 'out.json')) as f: return json.load(f)

def L(v):
    """a value R gave as a single number, as a list of one"""
    return v if isinstance(v, list) else [v]

def rver(*pkgs):
    out = r('out <- list(R = paste(R.version$major, R.version$minor, sep = "."), p = as.list(sapply(pk, function(x) as.character(packageVersion(x)))))', pk=list(pkgs) + ['jsonlite'])
    return ', '.join(['R ' + out['R']] + ['%s %s' % (k, out['p'][k]) for k in pkgs])

def pyver(*mods):
    import importlib
    names = {'scipy': 'SciPy', 'numpy': 'NumPy', 'statsmodels': 'statsmodels', 'pingouin': 'pingouin', 'pandas': 'pandas'}
    return ', '.join('%s %s' % (names.get(m, m), importlib.import_module(m).__version__) for m in mods)

def tol(rel=1e-8, abs_=1e-12):
    return {'rel': rel, 'abs': abs_}

def case(id, method, data, kind, tool, version, call, expected, fn, args, read, module=RESULTS, load=True, tolerance=None, script=None):
    """expected: {name: value} or {name: (value, tolerance)}; read: {name: dotted path in Tally's result}."""
    exp = []
    for k, v in expected.items():
        val, t = v if isinstance(v, tuple) else (v, tolerance or tol())
        exp.append({'name': k, 'value': float(val), 'tolerance': t})
    ref = {'kind': kind, 'tool': tool, 'version': version, 'call': call}
    if script: ref.update({'storedIn': 'engine/reference/cases-by-hand/make/' + script, 'at': id})
    ob = {'by': 'engine-call', 'module': module, 'fn': fn, 'args': args, 'read': {k: read[k] for k in expected}}
    if load: ob['load'] = True
    return {'id': id, 'method': method, 'data': data, 'reference': ref, 'expected': exp, 'test': {'file': TEST, 'line': 30}, 'obtain': ob}

def write(id, name, cases):
    path = os.path.join(HERE, '..', id + '.json')
    head = json.dumps({'format': 'tally-reference-cases/1', 'statistic': {'id': id, 'name': name}})
    body = []
    for c in cases:
        e = c.pop('expected')
        body.append('  ' + json.dumps(c)[:-1] + ',\n   "expected": [\n' + ',\n'.join('    ' + json.dumps(x) for x in e) + '\n   ]}')
    with open(path, 'w') as f: f.write(head[:-1] + ',\n "cases": [\n' + ',\n'.join(body) + '\n ]}\n')
    print('wrote', id, len(cases), 'cases')
