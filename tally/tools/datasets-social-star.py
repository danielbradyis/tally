"""Make star-students.csv from Project STAR (Achilles et al. 2008, Harvard Dataverse doi:10.7910/DVN/SIWH9F, CC0).

Source: STAR_Students.tab (Dataverse file 666716, https://dataverse.harvard.edu/api/access/datafile/666716),
11,601 pupils, 379 columns, tab-delimited, 13 MB. The source is under 20 MB, but it holds each pupil's month and
day of birth. With sex, race and school these could narrow down a person, so this script drops the two columns
birthmonth and birthday and keeps every other column and every row unchanged (birthyear is kept).
The output is comma-separated; "NA" stays as written.

Run:  python3 -I tally/tools/datasets-social-star.py <path to STAR_Students.tab> star-students.csv
"""
import csv, sys

DROP = {"birthmonth", "birthday"}
src, out = sys.argv[1], sys.argv[2]
with open(src, newline="", encoding="latin-1") as f, open(out, "w", newline="", encoding="utf-8") as g:
    r = csv.reader(f, delimiter="\t")
    head = next(r)
    idx = [i for i, h in enumerate(head) if h not in DROP]
    w = csv.writer(g)
    w.writerow([head[i] for i in idx])
    n = 0
    for row in r:
        if not row:
            continue
        w.writerow([row[i] for i in idx])
        n += 1
print(n, "rows,", len(idx), "columns")
