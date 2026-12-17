"""Collate the DATA blocks of the r8 persona reports. Run: python3 -I collate.py r8"""
import sys, os, re, collections, statistics
d = sys.argv[1]
runs = {}
for f in sorted(os.listdir(d)):
    if not f.endswith(".md"): continue
    t = open(os.path.join(d, f), encoding="utf8").read()
    m = re.search(r"\n[*#` ]*DATA[*`:]*[ \t]*\n(.*?)\n[*` ]*END", t, re.S)
    if not m: print("NO DATA BLOCK:", f); continue
    name = f[:-3]; study, prof = name.rsplit("-", 1)
    r = {"study": study, "prof": prof, "screens": {}, "jumps": "", "better": "", "wrong": [], "quit": "none", "readback": "?", "stopped": "?", "taps": None, "boxes": None}
    for line in m.group(1).splitlines():
        p = [x.strip() for x in line.split("|")]
        if not p[0]: continue
        if p[0].startswith("Q") and len(p) >= 4:
            q = p[0]; kv = {}
            for x in p[1:]:
                if "=" in x: k, v = x.split("=", 1); kv[k.strip()] = v.strip()
            try: w = int(kv.get("worry", "0"))
            except: w = 0
            r["screens"][q] = {"worry": w, "sure": kv.get("sure", "?"), "problem": kv.get("problem", "none"), "flow": kv.get("flow", "?").upper()[:1]}
        elif p[0] == "WRONG" and p[1].lower() != "none": r["wrong"].append((p[1], p[2] if len(p) > 2 else ""))
        elif p[0] == "JUMPS": r["jumps"] = p[1] if len(p) > 1 else ""
        elif p[0] == "BETTER": r["better"] = p[1] if len(p) > 1 else ""
        elif p[0] == "QUIT": r["quit"] = p[1]
        elif p[0] == "READBACK": r["readback"] = p[1].lower()
        elif p[0] == "STOPPED": r["stopped"] = p[1].lower()
        elif p[0] == "TAPS":
            try: r["taps"] = int(re.sub(r"\D", "", p[1]))
            except: pass
        elif p[0] == "BOXES":
            try: r["boxes"] = int(re.sub(r"\D", "", p[1]))
            except: pass
    runs[name] = r
print(f"{len(runs)} runs\n")
order = ["45", "60", "75", "90", "tech"]
# per run
print("| Run | Worst worry | Wrong | Quit | Read-back | Stopped | Taps | Boxes |")
print("|---|---|---|---|---|---|---|---|")
for n, r in sorted(runs.items(), key=lambda x: (x[1]["study"], order.index(x[1]["prof"]) if x[1]["prof"] in order else 9)):
    ww = max([s["worry"] for s in r["screens"].values()] or [0])
    wq = ", ".join(q for q, s in r["screens"].items() if s["worry"] == ww and ww >= 2)
    print(f"| {n} | {ww} ({wq}) | {len(r['wrong'])}: {'; '.join(q+' '+w for q,w in r['wrong'])} | {r['quit']} | {r['readback']} | {r['stopped']} | {r['taps']} | {r['boxes']} |")
# by profile
print("\n| Profile | Runs | Mean worst worry | Runs with worry 3+ | Wrong answers | Read-back yes/mostly/no | Stopped |")
print("|---|---|---|---|---|---|---|")
for p in order:
    rs = [r for r in runs.values() if r["prof"] == p]
    if not rs: continue
    wws = [max([s["worry"] for s in r["screens"].values()] or [0]) for r in rs]
    rb = collections.Counter(r["readback"] for r in rs)
    print(f"| {p} | {len(rs)} | {statistics.mean(wws):.1f} | {sum(1 for w in wws if w>=3)} | {sum(len(r['wrong']) for r in rs)} | {rb.get('yes',0)}/{rb.get('mostly',0)}/{rb.get('no',0)} | {sum(1 for r in rs if r['stopped']=='yes')} |")
# per screen
print("\n| Screen | Seen | Mean worry | Worry 3+ (runs) | Problems (count) | Wrong (runs) | Profiles with worry 3+ | Flow N/J/R |")
print("|---|---|---|---|---|---|---|---|")
screens = collections.defaultdict(list)
for n, r in runs.items():
    for q, s in r["screens"].items(): screens[q].append((n, s, r["prof"]))
wrongs = collections.defaultdict(list)
for n, r in runs.items():
    for q, w in r["wrong"]: wrongs[q.split()[0]].append(n)
def qkey(q):
    m = re.match(r"Q(\d+)([a-z]?)", q); return (int(m.group(1)), m.group(2)) if m else (99, q)
for q in sorted(screens, key=qkey):
    rows = screens[q]
    mw = statistics.mean(s["worry"] for _, s, _ in rows)
    hi = [(n, p) for n, s, p in rows if s["worry"] >= 3]
    probs = collections.Counter(s["problem"] for _, s, _ in rows if s["problem"] != "none")
    fl = collections.Counter(s.get("flow", "?") for _, s, _ in rows)
    print(f"| {q} | {len(rows)} | {mw:.1f} | {len(hi)} | {', '.join(f'{k} {v}' for k,v in probs.most_common())} | {len(wrongs.get(q,[]))} | {', '.join(sorted(set(p for _,p in hi), key=lambda x: order.index(x) if x in order else 9))} | {fl.get('N',0)}/{fl.get('J',0)}/{fl.get('R',0)} |")
# saturation: distinct (screen, problem) issues found by first k runs per study, in profile order
print("\nJumps named (what the agent expected next):")
for n, r in sorted(runs.items()):
    if r["jumps"] and r["jumps"].lower() not in ("none", ""): print(f"  {n}: {r['jumps']}")
print("\nBetter questions proposed (screens with a problem or worry 2+):")
for n, r in sorted(runs.items()):
    if r["better"] and r["better"].lower() not in ("none", ""): print(f"  {n}: {r['better']}")
print("\nSaturation: distinct screen-problems found by the first k profiles (order 45, 60, 75, 90, tech), summed over studies")
studies = sorted(set(r["study"] for r in runs.values()))
tot = [0]*5
for st in studies:
    seen = set(); cum = []
    for p in order:
        r = runs.get(f"{st}-{p}")
        if r:
            for q, s in r["screens"].items():
                if s["problem"] != "none" or s["worry"] >= 2: seen.add((q, s["problem"]))
            for q, w in r["wrong"]: seen.add((q.split()[0], "WRONG"))
        cum.append(len(seen))
    print(f"  {st}: {cum}")
    for i, c in enumerate(cum): tot[i] += c
print(f"  all: {tot}")
