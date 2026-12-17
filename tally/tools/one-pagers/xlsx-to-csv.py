#!/usr/bin/env python3
# The two hydrogen-water workbooks (Zenodo 20492716 and 18184954, CC BY 4.0) as CSV for tools/one-pagers/specs.mjs, which reads CSV only.
# The values are unchanged; two things change and are said in docs/reference/datasets.md: the units row under the header is dropped
# (the units go into the column name, "RMSSD sta (ms)"), and the participant and session labels, written once at the top of each block
# in the workbook, are filled down to every row. Run in tally/: python3 tools/one-pagers/xlsx-to-csv.py   (needs openpyxl)
# MIT License, Copyright (c) 2026 Daniel Brady.
import csv, os
import openpyxl

DS = os.path.join(os.path.dirname(__file__), '..', '..', 'test-samples', 'datasets')
JOBS = [('hydrogen-athletes-hrv.xlsx', 'Participants', 'hydrogen-athletes-participants.csv'), ('hydrogen-athletes-hrv.xlsx', 'HRV', 'hydrogen-athletes-hrv.csv'),
        ('hydrogen-finswimmers.xlsx', 'Participants', 'hydrogen-finswimmers-participants.csv'), ('hydrogen-finswimmers.xlsx', 'RPE', 'hydrogen-finswimmers-rpe.csv')]
for book, sheet, out in JOBS:
    rows = list(openpyxl.load_workbook(os.path.join(DS, book), data_only=True)[sheet].iter_rows(values_only=True))
    head = [h if not u else f'{h} {u}' for h, u in zip(rows[0], rows[1])]
    fill = [None] * len(head)
    with open(os.path.join(DS, out), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f, lineterminator='\n'); w.writerow(head)
        for r in rows[2:]:
            if all(v is None for v in r): continue
            r = list(r)
            for i in range(min(3, len(r))):   # the label columns written once per block: Participant, Testing (and Phase where blank)
                if r[i] is None and i < 2: r[i] = fill[i]
                fill[i] = r[i]
            w.writerow(['' if v is None else v for v in r])
    print('wrote', out)

# The runners' time to exhaustion (PLOS ONE 17(12): e0279307, S2 File, CC BY 4.0): Excel keeps TTE as a time of day, 7:47 standing for 7 min
# 47 s (the column is headed "(min:s)"); it is written in seconds, as "TTE (s)", the other columns unchanged.
rows = list(openpyxl.load_workbook(os.path.join(DS, 'hydrogen-runners-tte.xlsx'), data_only=True).worksheets[0].iter_rows(values_only=True))
head = [h if not u else f'{h} {u}' for h, u in zip(rows[0], rows[1])]; head[3] = 'TTE (s)'
with open(os.path.join(DS, 'hydrogen-runners-tte.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f, lineterminator='\n'); w.writerow(head)
    for r in rows[2:]:
        if r[0] is None: continue
        r = list(r); r[3] = r[3].hour * 60 + r[3].minute; w.writerow(r)
print('wrote hydrogen-runners-tte.csv')
