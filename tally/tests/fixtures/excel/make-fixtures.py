#!/usr/bin/env python3
"""Makes the fixtures of tests/excel-xlsx.test.mjs and the expected values beside them (job excel-e, 28 Nov 2026).

Run in the build container only, from tally/:  python3 -I tests/fixtures/excel/make-fixtures.py
Needs openpyxl (MIT) and, for one file, LibreOffice; neither ships with Tally and no code of theirs is in Tally.
The files are Tally's own test data (MIT, Copyright (c) 2026 Daniel Brady): invented values, no real data.

  written.xlsx      written by openpyxl: every cell type, merged blocks, hidden and very hidden sheets, hidden rows and columns
  written-1904.xlsx the same dates in the 1904 date system
  raw.xlsx          XML written by hand below and zipped with Python's zipfile: formulas with saved results, text inside
                    the cell, text in several runs with a phonetic guide, cells without positions, the days around 29 February 1900
  libre.xlsx        libre-source.csv converted by LibreOffice (a third writer; formulas with saved results)
  expected.json     what openpyxl reads from each of them (data_only, so formulas give their saved result)
"""
import datetime, hashlib, json, os, shutil, subprocess, sys, tempfile, zipfile
import openpyxl
from openpyxl.styles import numbers

HERE = os.path.dirname(os.path.abspath(__file__))


def written(path, date1904):
    wb = openpyxl.Workbook()
    wb.epoch = openpyxl.utils.datetime.CALENDAR_MAC_1904 if date1904 else openpyxl.utils.datetime.CALENDAR_WINDOWS_1900
    ws = wb.active
    ws.title = 'Types'
    ws.append(['text', 'number', 'whole', 'flag', 'day', 'moment', 'clock'])
    ws.append(['larva', 0.1 + 0.2, 42, True, datetime.date(2024, 2, 29), datetime.datetime(2023, 12, 31, 23, 59, 59), datetime.time(6, 30, 15)])
    ws.append(['café αβ 漢字 \U0001F9EA', -1.5e-7, 0, False, datetime.date(1999, 12, 31), datetime.datetime(2000, 1, 1, 12, 0, 0), datetime.time(23, 59, 59)])
    ws.append(['<b>&amp; "quoted" \'single\'', 1e300, -17, None, datetime.date(1904, 1, 2), datetime.datetime(1950, 6, 15, 8, 5, 0), datetime.time(0, 0, 1)])
    ws.append(['  spaces kept  ', 123456789.123456789, 1048576, True, datetime.date(1900, 3, 1) if not date1904 else datetime.date(1905, 3, 1), None, None])
    ws.append(['line one\nline two', 5e-324, None, None, datetime.date(9999, 12, 31), None, None])
    ws['A8'] = '=1+1'            # openpyxl writes a formula with no saved result
    ws['B8'] = 0.5
    ws['B8'].number_format = '0.00%'
    ws['C8'] = 45000
    ws['C8'].number_format = '#,##0.00 "d"'   # the letter d is inside quotes: a number, not a date
    ws['D8'] = 45000.25
    ws['D8'].number_format = 'yyyy-mm-dd hh:mm'
    ws['E8'] = 1.5
    ws['E8'].number_format = '[h]:mm:ss'      # elapsed time
    ws['F8'] = 45000
    ws['F8'].number_format = '[$-409]d\\-mmm\\-yy;@'
    ws['G8'] = '_x0041_ and _x000D_'           # openpyxl escapes what looks like an escape

    m = wb.create_sheet('Merged')
    m['A1'] = 'title over three'
    m.merge_cells('A1:C1')
    m['A2'] = 'side'
    m.merge_cells('A2:A4')
    m['B2'] = 1
    m['C4'] = 2
    m.merge_cells('E5:F6')
    m.row_dimensions[3].hidden = True
    m.column_dimensions['C'].hidden = True

    h = wb.create_sheet('Hidden')
    h['A1'] = 'out of sight'
    h.sheet_state = 'hidden'
    v = wb.create_sheet('Very hidden')
    v['B2'] = 7
    v.sheet_state = 'veryHidden'
    wb.create_sheet('Empty')
    wb.save(path)


CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'
RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
WB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><sheets><sheet name="Formulas &amp; text" sheetId="1" r:id="rId1"/><sheet name="Days" sheetId="2" r:id="rId2"/></sheets></workbook>'
WBRELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
SST = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4"><si><t>plain</t></si><si><r><t>bold </t></r><r><rPr><b/></rPr><t xml:space="preserve">and plain</t></r></si><si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si><si><t>a &lt; b &amp; c &#233; &#x3b1;</t></si></sst>'
# cell styles: 0 General, 1 built-in date (14), 2 built-in date and time (22), 3 built-in time (21), 4 custom date, 5 percent
STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="14" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="21" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'
SHEET1 = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:XFD1048576"/><sheetData>'
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>'
          '<row r="2"><c r="A2"><f>SUM(B2:C2)</f><v>7.25</v></c><c r="B2"><v>3</v></c><c r="C2"><v>4.25</v></c><c r="D2" t="str"><f>A1&amp;"!"</f><v>plain!</v></c><c r="E2" t="b"><f>B2&gt;C2</f><v>0</v></c><c r="F2" t="e"><f>1/0</f><v>#DIV/0!</v></c><c r="G2" s="1"><f>DATE(2024,3,5)</f><v>45356</v></c></row>'
          '<row r="3"><c r="A3" t="inlineStr"><is><t>inside the cell</t></is></c><c r="B3" t="inlineStr"><is><r><t>two </t></r><r><rPr><i/></rPr><t>runs</t></r></is></c><c r="C3" t="b"><v>1</v></c><c r="D3" s="5"><v>0.125</v></c><c r="E3" t="n"><v>1.7976931348623157E+308</v></c><c r="F3"><v>-0</v></c></row>'
          '<row><c><v>10</v></c><c><v>20</v></c><c t="s"><v>0</v></c></row>'
          '<row r="7"><c r="C7"><v>0.30000000000000004</v></c><c r="XFD7"><v>1</v></c></row>'
          '</sheetData><mergeCells count="1"><mergeCell ref="A9:B10"/></mergeCells></worksheet>')
DAYS = [0.25, 1, 2, 58, 59, 61, 62, 366, 367, 25569, 45356, 45356.5, 45356.999988425923, 44927.000011574073, 2958465]
SHEET2 = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
          + ''.join('<row r="%d"><c r="A%d" s="1"><v>%r</v></c><c r="B%d" s="2"><v>%r</v></c><c r="C%d" s="4"><v>%r</v></c><c r="D%d"><v>%r</v></c></row>' % (i + 1, i + 1, d, i + 1, d, i + 1, d, i + 1, d) for i, d in enumerate(DAYS))
          + '</sheetData></worksheet>')


def raw(path):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, text in [('[Content_Types].xml', CT), ('_rels/.rels', RELS), ('xl/workbook.xml', WB), ('xl/_rels/workbook.xml.rels', WBRELS),
                           ('xl/sharedStrings.xml', SST), ('xl/styles.xml', STYLES), ('xl/worksheets/sheet1.xml', SHEET1), ('xl/worksheets/sheet2.xml', SHEET2)]:
            info = zipfile.ZipInfo(name, (2026, 11, 28, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, text)


def libre(path):
    src = os.path.join(HERE, 'libre-source.csv')
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copy(src, os.path.join(tmp, 'libre.csv'))
        subprocess.run(['soffice', '--headless', '-env:UserInstallation=file://' + tmp + '/profile', '--convert-to', 'xlsx:Calc MS Excel 2007 XML',
                        '--infilter=CSV:44,34,76,1,,1033,false,true', '--outdir', tmp, os.path.join(tmp, 'libre.csv')], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        shutil.copy(os.path.join(tmp, 'libre.xlsx'), path)


def value(c):
    v = c.value
    if v is None:
        return None
    if c.data_type == 'e':
        return {'type': 'error', 'value': v}
    if isinstance(v, bool):
        return {'type': 'boolean', 'value': v}
    if isinstance(v, datetime.datetime):
        return {'type': 'date', 'value': v.isoformat(timespec='milliseconds' if v.microsecond else 'seconds') if (v.hour or v.minute or v.second or v.microsecond) else v.date().isoformat()}
    if isinstance(v, datetime.date):
        return {'type': 'date', 'value': v.isoformat()}
    if isinstance(v, datetime.time):
        return {'type': 'date', 'value': v.isoformat(timespec='milliseconds' if v.microsecond else 'seconds')}
    if isinstance(v, datetime.timedelta):
        return {'type': 'elapsed', 'value': v.total_seconds() / 86400}
    if isinstance(v, (int, float)):
        return {'type': 'number', 'value': v}
    return {'type': 'text', 'value': v}


def expected(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    out = {'sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest(), 'size': os.path.getsize(path),
           'date1904': wb.epoch == openpyxl.utils.datetime.CALENDAR_MAC_1904, 'sheets': []}
    for ws in wb.worksheets:
        cells = {}
        for row in ws.iter_rows():
            for c in row:
                v = value(c)
                if v is not None:
                    cells[c.coordinate] = v
        out['sheets'].append({'name': ws.title, 'state': ws.sheet_state, 'cells': cells, 'merged': sorted(str(r) for r in ws.merged_cells.ranges),
                              'hiddenRows': sorted(i for i, d in ws.row_dimensions.items() if d.hidden),
                              'hiddenCols': sorted(k for k, d in ws.column_dimensions.items() if d.hidden)})
    return out


def main():
    made = {}
    written(os.path.join(HERE, 'written.xlsx'), False)
    written(os.path.join(HERE, 'written-1904.xlsx'), True)
    raw(os.path.join(HERE, 'raw.xlsx'))
    if '--libre' in sys.argv:
        libre(os.path.join(HERE, 'libre.xlsx'))
    for name in ['written.xlsx', 'written-1904.xlsx', 'raw.xlsx', 'libre.xlsx']:
        made[name] = expected(os.path.join(HERE, name))
    made['_made_with'] = 'openpyxl ' + openpyxl.__version__
    with open(os.path.join(HERE, 'expected.json'), 'w', encoding='utf-8') as f:
        json.dump(made, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write('\n')


main()
