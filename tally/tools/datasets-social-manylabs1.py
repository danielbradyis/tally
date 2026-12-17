"""Make manylabs1-subset.csv from the Many Labs 1 cleaned data (Klein et al. 2014, OSF wx7ck, CC0).

Source: OSF component pqf9r, Datasets.zip (https://osf.io/download/nqg97/), file
Data/Tab.delimited.Cleaned.dataset.WITH.variable.values.dat (6,344 participants, 382 columns, 36 MB).
The source is over Tally's 20 MB limit, so this script keeps every row and only the columns listed below:
the design (site, setting, session, experimenter sex, task order), age and sex, and the conditions and
outcomes of the replicated effects. It drops free text, browser strings, user ids, task URLs and the
fuller demographics (race, ethnicity, religion, citizenship, language, major, politics) to lower any
chance of identifying a person. Values are copied unchanged.

Run:  python3 -I tally/tools/datasets-social-manylabs1.py <path to the .dat file> manylabs1-subset.csv
"""
import csv, sys

KEEP = """session_id creation_date session_date referrer sample us_or_international lab_or_online
compensation recruitment separatedornot numparticipants expgender age sex partgender
sunkgroup sunkDV gainlossgroup gainlossDV
anch1group anch2group anch3group anch4group anchoring1 anchoring2 anchoring3 anchoring4
gambfalgroup gambfalDV scalesgroup scales reciprocitygroup reciprocityus
allowedforbiddenGroup allowedforbidden quoteGroup quote
flagGroup flagdv flagdv1 flagdv2 flagdv3 flagdv4 flagdv5 flagdv6 flagdv7 flagdv8 flagfilter
Sysjust sysjust1 sysjust2 sysjust3 sysjust4 sysjust5 sysjust6 sysjust7 sysjust8 MoneyGroup moneyfilter
ContactGroup Imagineddv imaginedexplicit1 imaginedexplicit2 imaginedexplicit3 imaginedexplicit4
artwarm mathwarm IATexp.overall d_art iat_exclude
scalesorder reciprocorder diseaseforder quoteorder flagprimorder sunkcostorder anchorinorder
allowedforder gamblerforder moneypriorder imaginedorder iatorder""".split()

src, out = sys.argv[1], sys.argv[2]
with open(src, newline="", encoding="latin-1") as f, open(out, "w", newline="", encoding="utf-8") as g:
    r = csv.reader(f, delimiter="\t")
    head = r.__next__()
    idx = [head.index(k) for k in KEEP]
    w = csv.writer(g)
    w.writerow(KEEP)
    n = 0
    for row in r:
        if not any(row):
            continue
        row += [""] * (len(head) - len(row))
        w.writerow([row[i] for i in idx])
        n += 1
print(n, "rows,", len(KEEP), "columns")
