/* The study the figure page draws, read from the open project's own datasheet (no screen code; tested in Node).
   TallyFigurePage.study.fromSheet({ cols, labels, info, title, engine }) -> a study as figure-page.js takes it, or
   { ok: false, reason, detail }. A study carries `skipped`: [{ column, reason, detail }], the measure columns that
   cannot be drawn, each with the hand-over's reason; the page names every one of them.
   - cols: [{ name, cells }], the sheet's columns as typed; labels: TallyHandover.forSheet(table.meta); info: per
     column, the title row's own words ({ one, many }, sheet.js), where the user gave them; engine: { unitRows }.
   - Which columns are read, which rows are left out and what is counted is the hand-over's rule (handover.js), the
     same as for the result and the report: a figure never counts another n. Where several rows belong to one unit
     (larvae in a cage, plants in a pot), a dot is the unit's mean, the engine's own (unitRows), and the caption
     says so. Where the labels do not say what the unit is, nothing is drawn and one line says why.
   - Nothing here is made for one field: every word of the study is the user's own label or a general one.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = n => String(n === undefined || n === null ? '' : n).replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
  const inBrackets = n => { const m = /\(([^()]{1,60})\)\s*$/.exec(String(n || '')); return m ? m[1].trim() : ''; };
  const short = u => { const m = /\(([^)]+)\)/.exec(u || ''); return (m ? m[1] : String(u || '')).trim(); };   // "gram (g)" -> "g", as plan.js unitShort
  const word = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : '');
  /* decimal commas: the same rule as handover.js (tests/quick-routing-audit.test.mjs keeps identify.js, handover.js and this file equal) */
  const MISSING_CELL = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?|\.|-|\u2014|\u2013)\s*$/i;
  const EU_CELL = /^\s*[-+]?\d+,\d+\s*$/, EU_THOUS = /^\s*[-+]?[1-9]\d{0,2},\d{3}\s*$/, EU_DOT = /^\s*[-+]?(?:\d+\.\d+|\.\d+)(?:[eE][-+]?\d+)?\s*$/, EU_WHOLE = /^\s*[-+]?\d+\s*$/;
  function colUsesEuroDecimal(cells) {
    if (!Array.isArray(cells)) return false;
    let sure = 0;
    for (const v of cells) {
      if (typeof v === 'number') { if (!Number.isInteger(v)) return false; continue; }
      if (typeof v !== 'string' || v.trim() === '' || MISSING_CELL.test(v)) continue;
      if (EU_DOT.test(v)) return false;
      if (EU_CELL.test(v)) { if (!EU_THOUS.test(v)) sure++; }
      else if (!EU_WHOLE.test(v)) return false;
    }
    return sure >= 1;
  }
  const euroCell = v => (typeof v === 'string' && EU_CELL.test(v) ? v.replace(',', '.') : v);
  const euroCols = cols => (Array.isArray(cols) ? cols.map(c => (isRec(c) && colUsesEuroDecimal(c.cells) ? Object.assign({}, c, { cells: c.cells.map(euroCell) }) : c)) : cols);
  const NUM_CELL = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* match data.js and handover.js lostDigits: reject 17-digit IDs beyond 2^53 and underflow to 0 */
  const lostDigits = (s, v) => (v === 0 ? /[1-9]/.test(s.replace(/[eE].*$/, '')) : (Math.abs(v) > Number.MAX_SAFE_INTEGER && /^[+-]?\d+$/.test(s) && BigInt(s.replace(/^\+/, '')) !== BigInt(v)));
  const safeNum = sv => { const s = String(sv == null ? '' : sv).trim(); if (!s || !NUM_CELL.test(s)) return NaN; const x = Number(s); return Number.isFinite(x) && !lostDigits(s, x) ? x : NaN; };
  const cellNumbers = cells => { const eu = colUsesEuroDecimal(cells); return cells.map(v => { const x = eu ? euroCell(v) : v; return typeof x === 'number' ? (Number.isFinite(x) ? x : NaN) : typeof x === 'string' && !MISSING_CELL.test(x) ? safeNum(x) : NaN; }); };
  const no = (reason, detail) => ({ ok: false, reason, detail: detail === undefined ? null : detail });
  /* Extract a common time prefix from repeated column names ("Day 1", "Day 2", ... -> xLabel: "Day", tickLabels: ["1", "2", ...]) */
  function splitTimeCats(rawCats) {
    const clean = (rawCats || []).map(x => String(x || '').trim());
    if (clean.length < 2) return { xLabel: '', tickLabels: clean };
    const m0 = /^(day|days|week|weeks|wk|hour|hours|hr|hrs|minute|minutes|min|month|months|year|years|yr|timepoint|time|t|d|w|h)\s*[-_#:]?\s*([0-9]+(?:\.[0-9]+)?)$/i.exec(clean[0]);
    if (!m0) return { xLabel: '', tickLabels: clean };
    const pfx0 = m0[1].toLowerCase().replace(/s$/, '');
    const nums = [];
    for (const s of clean) {
      const m = /^(day|days|week|weeks|wk|hour|hours|hr|hrs|minute|minutes|min|month|months|year|years|yr|timepoint|time|t|d|w|h)\s*[-_#:]?\s*([0-9]+(?:\.[0-9]+)?)$/i.exec(s);
      if (!m || m[1].toLowerCase().replace(/s$/, '') !== pfx0) return { xLabel: '', tickLabels: clean };
      nums.push(m[2]);
    }
    const NICE = { day: 'Day', week: 'Week', wk: 'Week', hour: 'Hour', hr: 'Hour', minute: 'Minute', min: 'Minute', month: 'Month', year: 'Year', yr: 'Year', timepoint: 'Timepoint', time: 'Time', t: 'Time', d: 'Day', w: 'Week', h: 'Hour' };
    return { xLabel: NICE[pfx0] || (pfx0[0].toUpperCase() + pfx0.slice(1)), tickLabels: nums };
  }
  function inferMeasureWord(info, tcCols, fallback, yUnit) {
    for (const j of tcCols) {
      const m = isRec(info[j]) && word(info[j].measured);
      if (m) return m;
    }
    if (word(fallback)) return word(fallback);
    if (/^(pg|ng|µg|ug|mg|g|kg)$/i.test(String(yUnit || '').trim())) return 'Mass';
    return '';
  }

  /* the species and strain the title row gives (Part B: "species and strain in the legend"): the measured column's own, else any column's */
  function living(info, measures) {
    const of = k => { for (const j of measures.map(m => m.col).filter(Number.isInteger).concat(info.map((x, j) => j))) { const v = isRec(info[j]) ? word(info[j][k]) : ''; if (v) return v; } return ''; };
    const species = of('species'), strain = of('strain');
    return species || strain ? { species, strain } : {};
  }
  /* the figure's labels as checked in the right panel once the data were in (panel.js C18; preview v4, 6 Dec 2026): the title, the y title of
     the first measurement and the title-row fields chosen for the legend, each with its value */
  function checked(f, info, measures) {
    if (!isRec(f)) return {};
    const of = k => { for (const j of measures.map(m => m.col).filter(Number.isInteger).concat(info.map((x, j) => j))) { const v = isRec(info[j]) ? word(info[j][k]) : ''; if (v) return v; } return ''; };
    const legend = Array.isArray(f.legend) ? f.legend.filter(k => ['species', 'strain', 'started', 'kept', 'by'].includes(k)).map(k => ({ k, text: of(k) })).filter(x => x.text) : null;
    return { fig: { title: typeof f.title === 'string' ? f.title : '', y: typeof f.y === 'string' ? f.y : '', legend } };
  }
  const TWOWAY = ['twoway', 'logtwoway', 'nbtwoway', 'ordinal2', 'logit2'];
  function fromSheet(arg) {
    const a = isRec(arg) ? arg : {}, H = root.TallyHandover, cols = euroCols(a.cols), labels = a.labels, info = Array.isArray(a.info) ? a.info : [];
    if (!H || !Array.isArray(cols) || !isRec(labels)) return no('bad_input');
    /* a sheet with nothing typed in it: said as that, before any word about labels */
    if (!cols.some(c => isRec(c) && Array.isArray(c.cells) && c.cells.some(v => v !== null && v !== undefined && String(v).trim() !== ''))) return no('empty');
    /* one source of labels (names.js), when the page hands the sheet itself: the title row's name and unit, the groups as the user named them */
    const N = root.TallyNames, T = N && isRec(a.table) && Array.isArray(a.table.cols) ? a.table : null, control = typeof a.control === 'string' ? a.control : '';
    const unitText = j => (T ? N.unitOf(T, j) : short(isRec(labels.cols[j]) && labels.cols[j].unit ? labels.cols[j].unit : inBrackets(cols[j].name)));
    const nameText = j => (T ? N.nameOf(T, j) : bare(cols[j].name));
    /* the person's own word for what was measured (the plan's answers: plants, mice, people), used only where the title row gives none and a row is one unit; never a made-up default */
    const subject = isRec(a.subject) && typeof a.subject.one === 'string' && typeof a.subject.many === 'string' ? { one: word(a.subject.one), many: word(a.subject.many) } : { one: '', many: '' };
    const words = j => (j >= 0 && isRec(info[j]) ? { one: word(info[j].one), many: word(info[j].many) } : { one: '', many: '' });
    const sheetRec = isRec(labels.sheet) ? labels.sheet : {};
    /* the rows the analysis would leave out for a manual mark, read from the one ledger (handover.js) so a mark on the Group, ID or Holder column is treated as the analysis treats it,
       and a mark on a column the figure does not use is not; skip: the columns whose marks the figure already handles cell by cell. null where the ledger is unavailable (the figure then keeps its own reading). */
    const ledgerMarked = (measureCol, group, skip) => {
      try {
        if (typeof H.ledger !== 'function' || !Number.isInteger(measureCol) || !cols[measureCol]) return null;
        const led = H.ledger({ cols, labels, options: { measure: cols[measureCol].name, group: Number.isInteger(group) ? group : -1 } });
        if (!led || led.version !== 1 || !Array.isArray(led.omittedUnits)) return null;
        const nm = x => (typeof H.norm === 'function' ? H.norm(x) : String(x == null ? '' : x).trim());
        const ignore = new Set((skip || []).map(j => nm(cols[j] ? cols[j].name : '')));
        const rows = new Set();
        for (const u of led.omittedUnits) {
          if (!Array.isArray(u.reasons) || !u.reasons.includes('excluded')) continue;
          if (Array.isArray(u.on) && u.on.length && u.on.every(n => ignore.has(n))) continue;
          for (const r of u.rows || []) rows.add(r);
        }
        return rows;
      } catch (e) { return null; }
    };

    /* Direct descriptive figure-only mode (no statistical test required; Daniel, 13 Dec 2026):
       plots the user's selected columns straight away with no P values or significance brackets, while still
       respecting right-click exclusions/drop-outs and passing full annotation + data-shape metadata for
       exploratory test suggestions. */
    const plotSpec = isRec(a.plotSpec) && a.plotSpec.figureOnly === true
      ? a.plotSpec
      : (isRec(sheetRec.plotSpec) && sheetRec.plotSpec.figureOnly === true ? sheetRec.plotSpec : null);
    if (plotSpec && Array.isArray(plotSpec.cols) && plotSpec.cols.length) {
      const numRe = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
      const defNameRe = /^Column\s+\d+$/i;
      const pCols = [...new Set(plotSpec.cols.filter(j => Number.isInteger(j) && j >= 0 && j < cols.length))];
      if (pCols.length) {
        const leftWhole = new Set(), leftCell = new Set();
        for (const q of Array.isArray(sheetRec.left) ? sheetRec.left : []) {
          if (!isRec(q) || !Number.isInteger(q.row)) continue;
          if (q.col === undefined || q.col === null) leftWhole.add(q.row);
          else leftCell.add(q.row + ',' + q.col);
        }
        const nRows = Math.max(...cols.map(c => (Array.isArray(c.cells) ? c.cells.length : 0)), 0);
        const pSet = new Set(pCols);
        const groupChoices = [];
        for (let j = 0; j < cols.length; j++) {
          if (pSet.has(j)) continue;
          const vals = (cols[j].cells || []).slice(0, nRows).map(v => (v === null || v === undefined ? '' : String(v).trim())).filter(Boolean);
          if (vals.length < 4) continue;
          if (vals.every(v => numRe.test(v))) continue;
          const uniq = [...new Set(vals)];
          if (uniq.length >= 2 && uniq.length <= 20 && uniq.length <= 0.5 * vals.length) {
            groupChoices.push({ col: j, name: nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)) });
          }
        }
        groupChoices.sort((a, b) => (/^(sex|gender)$/i.test(b.name) ? 1 : 0) - (/^(sex|gender)$/i.test(a.name) ? 1 : 0));
        const gCol = Number.isInteger(plotSpec.group) && plotSpec.group >= 0 && plotSpec.group < cols.length && !pSet.has(plotSpec.group) ? plotSpec.group : -1;
        const holderChoices = groupChoices.filter(c => c.col !== gCol);
        const infoOne = () => {
          for (const j of pCols.concat(info.map((_, k) => k))) {
            const wj = words(j);
            if (wj.one) return wj;
          }
          return subject;
        };
        const subW = infoOne();
        const yNames = pCols.map(j => nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)));
        const yUnits = pCols.map(j => unitText(j));
        if ((plotSpec.mode === 'wideGroups' || plotSpec.mode === 'timecourse') &&
            new Set(yUnits).size > 1) return no('figure_units');
        const hasTitles = pCols.every(j => !defNameRe.test(String(cols[j].name || '').trim())) && (gCol < 0 || !defNameRe.test(String(cols[gCol].name || '').trim()));
        const hasUnits = yUnits.some(Boolean);
        const hasSubject = !!(subW.one || living(info, pCols.map(j => ({ col: j }))).species);
        const togetherKnown = typeof sheetRec.together === 'boolean';
        const chartChoice = typeof plotSpec.chartChoice === 'string' ? plotSpec.chartChoice : '';
        const makeMeta = (mode, extra) => Object.assign({
          mode,
          cols: pCols.slice(),
          groupCol: gCol,
          groupName: gCol >= 0 ? (nameText(gCol) || bare(cols[gCol].name)) : '',
          groupChoices,
          holderChoices,
          paired: plotSpec.paired === true,
          chartChoice,
          yNames,
          yUnits,
          hasTitles,
          hasUnits,
          hasSubject,
          togetherKnown,
        }, extra || {});

        /* 1. Direct time-course / growth curve (3+ repeated numeric columns) */
        if (plotSpec.mode === 'timecourse' && pCols.length >= 3) {
          const rows = [];
          const tcLefts = [];
          let totalObs = 0;
          /* a mark on a column the figure does not read cell by cell (ID, Holder) leaves the whole row out, as in the analysis */
          const ledOut = ledgerMarked(pCols[0], gCol, pCols.concat(groupChoices.map(c => c.col), gCol >= 0 ? [gCol] : []));
          for (let r = 0; r < nRows; r++) {
            if (leftWhole.has(r) || (ledOut && ledOut.has(r))) continue;
            const vals = pCols.map(j => {
              if (leftCell.has(r + ',' + j)) return null;
              const nv = safeNum(cols[j].cells[r]);
              return Number.isFinite(nv) ? nv : null;
            });
            if (!vals.some(v => v !== null)) continue;
            /* honour group-cell exclusions across the active split column and alternate split columns without dropping rows needed by other splits */
            const gvals = {};
            for (const gc of groupChoices) gvals[gc.col] = leftCell.has(r + ',' + gc.col) ? '' : String(cols[gc.col].cells[r] == null ? '' : cols[gc.col].cells[r]).trim();
            if (gCol >= 0 && !(gCol in gvals)) gvals[gCol] = leftCell.has(r + ',' + gCol) ? '' : String(cols[gCol].cells[r] == null ? '' : cols[gCol].cells[r]).trim();
            if (gCol >= 0 && leftCell.has(r + ',' + gCol)) {
              tcLefts.push({ column: bare(cols[gCol].name), row: r + 1, n: 1, one: subW.one || 'row', many: subW.many || 'rows', text: [] });
            }
            rows.push({ vals, g: gvals });
          }
          const eligRows = gCol >= 0 ? rows.filter(q => q.g[gCol]) : rows;
          totalObs = eligRows.reduce((acc, q) => acc + q.vals.filter(v => v !== null).length, 0);
          if (eligRows.length >= 2 && totalObs >= 3) {
            const categories = yNames.slice();
            const split = splitTimeCats(categories);
            const uniqUnits = [...new Set(yUnits.filter(Boolean))];
            const yUnit = uniqUnits.length === 1 ? uniqUnits[0] : '';
            const yName = inferMeasureWord(info, pCols, a.measure, yUnit) || (yUnit ? root.TALLY_T.tr('Measurement') : root.TALLY_T.tr('Value'));
            const fact = { level: 'one', n: eligRows.length, rows: eligRows.length, averaged: false, column: '', one: subW.one || '', many: subW.many || '' };
            const gLevels = gCol >= 0 ? [...new Set(eligRows.map(q => q.g[gCol]).filter(Boolean))] : [];
            const realGroups = gLevels.length >= 2
              ? gLevels.map(gn => ({ name: gn, values: eligRows.filter(q => q.g[gCol] === gn).flatMap(q => q.vals.filter(v => v !== null)) }))
              : [{ name: yName, values: eligRows.flatMap(q => q.vals.filter(v => v !== null)) }];
            const dayCounts = pCols.map((j, idx) => ({ name: categories[idx], n: eligRows.filter(q => q.vals[idx] !== null).length }));
            const measures = [{ id: 'm0', name: yName, unit: yUnit, groups: realGroups, counted: fact }];
            return {
              ok: true, own: true, figureOnly: true, exploratory: true, aim: 'describe',
              title: word(a.title),
              given: gCol >= 0 ? bare(cols[gCol].name) : '',
              xTitle: isRec(a.figure) && typeof a.figure.x === 'string' && a.figure.x ? a.figure.x : (split.xLabel || root.TALLY_T.tr('Timepoint')),
              groupCol: gCol, grouped: gCol >= 0, counted: fact, measures, skipped: [], lefts: tcLefts,
              timeCourse: {
                cols: pCols, categories, tickLabels: split.tickLabels, xLabel: split.xLabel || root.TALLY_T.tr('Timepoint'),
                yName, yUnit, groupCol: gCol,
                groupName: gCol >= 0 ? nameText(gCol) : '', groupChoices,
                dayCounts, errorBar: 'sd', showIndiv: false, rows,
              },
              plotMeta: makeMeta('timecourse', { nGroups: gLevels.length, nRows: rows.length }),
              ...living(info, measures), ...checked(a.figure, info, measures),
              chartChoice, paired: true, planned: 'figure_only',
            };
          }
        }

        /* 2. Direct XY scatter (2 numeric columns, optional group split, plus all numeric columns for switching X/Y) */
        if (plotSpec.mode === 'scatter' && pCols.length >= 2) {
          const xCol = pCols[0], yCol = pCols[1];
          const numChoices = [];
          for (let j = 0; j < cols.length; j++) {
            let cnt = 0;
            for (let r = 0; r < nRows; r++) {
              if (leftWhole.has(r) || leftCell.has(r + ',' + j)) continue;
              if (Number.isFinite(safeNum(cols[j].cells[r]))) cnt++;
            }
            if (cnt >= 3 || j === xCol || j === yCol) {
              numChoices.push({ col: j, name: nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)), unit: unitText(j) || '' });
            }
          }
          const rows = [], allRows = [];
          let leftMissing = 0;
          for (let r = 0; r < nRows; r++) {
            if (leftWhole.has(r)) continue;
            const gvals = {};
            for (const gc of groupChoices) gvals[gc.col] = leftCell.has(r + ',' + gc.col) ? '' : String(cols[gc.col].cells[r] == null ? '' : cols[gc.col].cells[r]).trim();
            if (gCol >= 0 && !(gCol in gvals)) gvals[gCol] = leftCell.has(r + ',' + gCol) ? '' : String(cols[gCol].cells[r] == null ? '' : cols[gCol].cells[r]).trim();
            const vals = {};
            let anyVal = false;
            for (const nc of numChoices) {
              if (leftCell.has(r + ',' + nc.col)) { vals[nc.col] = null; continue; }
              const nv = safeNum(cols[nc.col].cells[r]);
              if (Number.isFinite(nv)) { vals[nc.col] = nv; anyVal = true; }
              else vals[nc.col] = null;
            }
            if (anyVal) allRows.push({ vals, g: gvals });
            if (leftCell.has(r + ',' + xCol) || leftCell.has(r + ',' + yCol)) continue;
            const sx = String(cols[xCol].cells[r] == null ? '' : cols[xCol].cells[r]).trim();
            const sy = String(cols[yCol].cells[r] == null ? '' : cols[yCol].cells[r]).trim();
            if (!sx && !sy) continue;
            const xv = safeNum(sx), yv = safeNum(sy);
            if (!Number.isFinite(xv) || !Number.isFinite(yv)) { leftMissing++; continue; }
            rows.push({ x: xv, y: yv, g: gvals });
          }
          const eligRel = gCol >= 0 ? rows.filter(q => q.g[gCol]) : rows;
          if (rows.length >= 3) {
            const xName = yNames[0], xUnit = yUnits[0], yName = yNames[1], yUnit = yUnits[1];
            const fact = { level: 'one', n: eligRel.length, rows: eligRel.length, averaged: false, column: '', one: subW.one || '', many: subW.many || '' };
            const measures = [
              Object.assign({ id: 'm' + yCol, name: yName, unit: yUnit, groups: [{ name: yName, values: rows.map(q => q.y) }], counted: fact }, T ? { col: yCol } : null),
              Object.assign({ id: 'm' + xCol, name: xName, unit: xUnit, groups: [{ name: xName, values: rows.map(q => q.x) }], counted: fact }, T ? { col: xCol } : null),
            ];
            const lefts = leftMissing > 0 ? [{ column: yName, n: leftMissing, one: fact.one, many: fact.many, text: [] }] : [];
            const gLevels = gCol >= 0 ? [...new Set(rows.map(q => q.g[gCol]).filter(Boolean))] : [];
            return {
              ok: true, own: true, figureOnly: true, exploratory: true, aim: 'describe',
              title: word(a.title),
              given: gCol >= 0 ? bare(cols[gCol].name) : '',
              xTitle: xName + (xUnit ? ' (' + xUnit + ')' : ''),
              groupCol: gCol, grouped: false, counted: fact, measures, skipped: [], lefts,
              relate: {
                xCol, yCol, xName, xUnit, yName, yUnit,
                groupCol: gCol, groupName: gCol >= 0 ? nameText(gCol) : '', groupChoices,
                numChoices, allRows,
                showLine: false, showBand: true, rows,
              },
              plotMeta: makeMeta('scatter', { xCol, yCol, nGroups: gLevels.length, nRows: rows.length }),
              ...living(info, measures), ...checked(a.figure, info, measures),
              chartChoice, paired: false, planned: 'figure_only',
            };
          }
        }

        /* 3. Direct wide columns side-by-side as groups (e.g. 2+ numeric columns treated as groups or paired) */
        if (plotSpec.mode === 'wideGroups' && pCols.length >= 2) {
          const groups = [];
          let totalRows = 0;
          if (plotSpec.paired === true) {
            for (let r = 0; r < nRows; r++) {
              if (leftWhole.has(r)) continue;
              const row = pCols.map(j => leftCell.has(r + ',' + j)
                ? '' : String(cols[j].cells[r] ?? '').trim());
              if (!row.some(Boolean)) continue;
              if (row.some(v => !Number.isFinite(safeNum(v))))
                return no('figure_pairs', { row: r + 1 });
            }
          }
          for (let idx = 0; idx < pCols.length; idx++) {
            const j = pCols[idx], vals = [];
            for (let r = 0; r < nRows; r++) {
              if (leftWhole.has(r) || leftCell.has(r + ',' + j)) continue;
              const nv = safeNum(cols[j].cells[r]);
              if (Number.isFinite(nv)) vals.push(nv);
            }
            if (vals.length) { groups.push({ name: yNames[idx], values: vals }); totalRows += vals.length; }
          }
          if (groups.length >= 2) {
            const uniqUnits = [...new Set(yUnits.filter(Boolean))];
            const yUnit = uniqUnits.length === 1 ? uniqUnits[0] : '';
            const yName = word(a.measure) || (yUnit ? root.TALLY_T.tr('Measurement') : root.TALLY_T.tr('Value'));
            const fact = { level: 'one', n: plotSpec.paired === true ? groups[0].values.length : totalRows, rows: totalRows, averaged: false, column: '', one: subW.one || '', many: subW.many || '' };
            const measures = [Object.assign({ id: 'm0', name: yName, unit: yUnit, groups, counted: fact }, T ? { col: pCols[0] } : null)];
            return {
              ok: true, own: true, figureOnly: true, exploratory: true, aim: 'describe',
              title: word(a.title), given: '', xTitle: '', groupCol: -1, grouped: true,
              counted: fact, measures, skipped: [], lefts: [],
              plotMeta: makeMeta(plotSpec.paired ? 'paired' : 'wideGroups', { nGroups: groups.length, nRows: totalRows }),
              ...living(info, measures), ...checked(a.figure, info, measures),
              chartChoice, paired: plotSpec.paired === true, planned: 'figure_only',
            };
          }
        }

        /* 4. Direct grouped long layout (1+ numeric columns split by groupCol) or 5. Single numeric column */
        const useGroup = plotSpec.mode === 'groups' && gCol >= 0;
        /* a second factor (two-way designs): the cell is the pair "a / b", so every subgroup is its own dot cloud */
        const g2Col = useGroup && Number.isInteger(plotSpec.group2) && plotSpec.group2 >= 0 && plotSpec.group2 < cols.length && plotSpec.group2 !== gCol && !pSet.has(plotSpec.group2) ? plotSpec.group2 : -1;
        const idColPlot = Array.isArray(labels.cols) ? labels.cols.findIndex(c => isRec(c) && c.role === 'id') : -1;
        const measures = [], lefts = [], skipped = [];
        let firstCounted = null, maxGroups = 1;
        for (let idx = 0; idx < pCols.length; idx++) {
          const j = pCols[idx], mName = yNames[idx], mUnit = yUnits[idx];
          const marked = useGroup ? ledgerMarked(j, gCol, []) : null;
          const by = new Map(), uniqIds = new Set();
          let miss = 0, used = 0;
          for (let r = 0; r < nRows; r++) {
            if (leftWhole.has(r) || leftCell.has(r + ',' + j) || (marked && marked.has(r))) continue;
            const rawG1 = useGroup ? String(cols[gCol].cells[r] == null ? '' : cols[gCol].cells[r]).trim() : '';
            const rawG2 = g2Col >= 0 ? String(cols[g2Col].cells[r] == null ? '' : cols[g2Col].cells[r]).trim() : '';
            const rawG = g2Col >= 0 && rawG1 && rawG2 ? rawG1 + ' / ' + rawG2 : (g2Col >= 0 ? '' : rawG1);
            if (useGroup && (!rawG || leftCell.has(r + ',' + gCol) || (g2Col >= 0 && leftCell.has(r + ',' + g2Col)))) { miss++; continue; }
            const sv = String(cols[j].cells[r] == null ? '' : cols[j].cells[r]).trim();
            if (!sv) { if (useGroup) miss++; continue; }
            const nv = safeNum(sv);
            if (!Number.isFinite(nv)) { miss++; continue; }
            const gk = useGroup ? rawG : mName;
            if (!by.has(gk)) by.set(gk, []);
            by.get(gk).push(nv);
            if (idColPlot >= 0) { const iv = String(cols[idColPlot].cells[r] == null ? '' : cols[idColPlot].cells[r]).trim(); if (iv) uniqIds.add(iv); }
            used++;
          }
          const groups = [...by.entries()].map(([k, vals]) => Object.assign(
            { name: T && useGroup && g2Col < 0 ? N.group(T, gCol, k, control) : k, values: vals },
            T && useGroup && g2Col < 0 ? { value: k } : null
          ));
          if (useGroup && groups.length === 1) return no('figure_group');
          if (!groups.length) {
            skipped.push({ column: mName, reason: 'no_values', detail: null });
            continue;
          }
          maxGroups = Math.max(maxGroups, groups.length);
          const fact = { level: 'one', n: used, rows: used, averaged: false, column: '', one: subW.one || '', many: subW.many || '', uniqueIds: uniqIds.size > 0 && uniqIds.size < used ? uniqIds.size : 0 };
          firstCounted = firstCounted || fact;
          measures.push(Object.assign({ id: 'm' + j, name: mName, unit: mUnit, groups, counted: fact }, T ? { col: j } : null));
          if (miss > 0) lefts.push({ column: mName, n: miss, one: fact.one, many: fact.many, text: [] });
        }
        if (measures.length) {
          const actualMode = useGroup && maxGroups >= 2 ? 'groups' : 'single';
          return {
            ok: true, own: true, figureOnly: true, exploratory: true, aim: 'describe',
            title: word(a.title),
            given: actualMode === 'groups' ? bare(cols[gCol].name) : '',
            xTitle: actualMode === 'groups' ? (T ? N.given(T, gCol) : bare(cols[gCol].name)) : '',
            groupCol: actualMode === 'groups' ? gCol : -1,
            grouped: actualMode === 'groups',
            counted: firstCounted,
            measures, skipped, lefts,
            plotMeta: makeMeta(actualMode, { nGroups: maxGroups, nRows: firstCounted ? firstCounted.n : 0 }),
            ...living(info, measures), ...checked(a.figure, info, measures),
            chartChoice, paired: false, planned: 'figure_only',
          };
        }
      }
    }

    const w = H.find({ cols, labels });
    if (!w.ok) return no(w.reason, w.detail);
    /* scatter / correlation / regression (two continuous variables, optionally split by a grouping column):
       build study.relate so the Figures page ALWAYS draws an editable scatter/trend figure instead of refusing */
    const SCAT_IDS = ['pearson', 'spearman', 'regression'];
    const relMeta = isRec(sheetRec.relate) ? sheetRec.relate : null;
    const isRelate = !!(relMeta && Number.isInteger(relMeta.x) && Number.isInteger(relMeta.y) && cols[relMeta.x] && cols[relMeta.y] && relMeta.x !== relMeta.y)
      || (SCAT_IDS.includes(word(a.planned)) && Array.isArray(w.measures) && w.measures.length >= 2);
    if (isRelate) {
      const xCol = relMeta && Number.isInteger(relMeta.x) && cols[relMeta.x] ? relMeta.x : w.measures[0];
      const yCol = relMeta && Number.isInteger(relMeta.y) && cols[relMeta.y] ? relMeta.y : w.measures[1];
      const numRe = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
      const leftWholeRel = new Set(), leftCell = new Set();
      for (const q of Array.isArray(sheetRec.left) ? sheetRec.left : []) {
        if (!isRec(q) || !Number.isInteger(q.row)) continue;
        if (q.col === undefined || q.col === null) leftWholeRel.add(q.row);
        else leftCell.add(q.row + ',' + q.col);
      }
      const nRows = Math.max(...cols.map(c => (c.cells || []).length), 0);
      const numChoices = [];
      for (let j = 0; j < cols.length; j++) {
        let cnt = 0;
        for (let r = 0; r < nRows; r++) {
          if (leftWholeRel.has(r) || leftCell.has(r + ',' + j)) continue;
          const s0 = String(cols[j].cells[r] == null ? '' : cols[j].cells[r]).trim();
          if (numRe.test(s0) && Number.isFinite(Number(s0))) cnt++;
        }
        if (cnt >= 3 || j === xCol || j === yCol) {
          numChoices.push({ col: j, name: nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)), unit: unitText(j) || '' });
        }
      }
      /* find text grouping columns (2..20 repeated values) so the Figures editor can split/unsplit by group */
      const groupChoices = [];
      for (let j = 0; j < cols.length; j++) {
        if (j === xCol || j === yCol) continue;
        const vals = (cols[j].cells || []).slice(0, nRows).map(v => (v === null || v === undefined ? '' : String(v).trim())).filter(Boolean);
        if (vals.length < 4) continue;
        if (vals.every(v => numRe.test(v))) continue;
        const uniq = [...new Set(vals)];
        if (uniq.length >= 2 && uniq.length <= 20 && uniq.length <= 0.5 * vals.length) {
          groupChoices.push({ col: j, name: nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)) });
        }
      }
      const gCol = relMeta && Number.isInteger(relMeta.group) && relMeta.group >= 0 && cols[relMeta.group]
        ? relMeta.group
        : (w.group >= 0 && w.group !== xCol && w.group !== yCol ? w.group : -1);
      const rows = [], allRows = [];
      let leftMissing = 0;
      for (let r = 0; r < nRows; r++) {
        if (leftWholeRel.has(r)) continue;
        const gvals = {};
        for (const gc of groupChoices) gvals[gc.col] = leftCell.has(r + ',' + gc.col) ? '' : String(cols[gc.col].cells[r] == null ? '' : cols[gc.col].cells[r]).trim();
        if (gCol >= 0 && !(gCol in gvals)) gvals[gCol] = leftCell.has(r + ',' + gCol) ? '' : String(cols[gCol].cells[r] == null ? '' : cols[gCol].cells[r]).trim();
        const vals = {};
        let anyVal = false;
        for (const nc of numChoices) {
          if (leftCell.has(r + ',' + nc.col)) { vals[nc.col] = null; continue; }
          const s0 = String(cols[nc.col].cells[r] == null ? '' : cols[nc.col].cells[r]).trim();
          if (numRe.test(s0) && Number.isFinite(Number(s0))) { vals[nc.col] = Number(s0); anyVal = true; }
          else vals[nc.col] = null;
        }
        if (anyVal) allRows.push({ vals, g: gvals });
        if (leftCell.has(r + ',' + xCol) || leftCell.has(r + ',' + yCol)) continue;
        const sx = String(cols[xCol].cells[r] == null ? '' : cols[xCol].cells[r]).trim();
        const sy = String(cols[yCol].cells[r] == null ? '' : cols[yCol].cells[r]).trim();
        if (!sx && !sy) continue;
        if (!numRe.test(sx) || !numRe.test(sy)) { leftMissing++; continue; }
        const xv = Number(sx), yv = Number(sy);
        if (!Number.isFinite(xv) || !Number.isFinite(yv)) { leftMissing++; continue; }
        rows.push({ x: xv, y: yv, g: gvals });
      }
      if (rows.length >= 3) {
        const eligRel = gCol >= 0 ? rows.filter(q => q.g[gCol]) : rows;
        const xName = nameText(xCol), xUnit = unitText(xCol), yName = nameText(yCol), yUnit = unitText(yCol);
        const yVals = eligRel.map(q => q.y), xVals = eligRel.map(q => q.x);
        const fact = { level: 'one', n: eligRel.length, rows: eligRel.length, averaged: false, column: '', one: subject.one || '', many: subject.many || '' };
        const measures = [
          Object.assign({ id: 'm' + yCol, name: yName, unit: yUnit, groups: [{ name: yName, values: yVals }], counted: fact }, T ? { col: yCol } : null),
          Object.assign({ id: 'm' + xCol, name: xName, unit: xUnit, groups: [{ name: xName, values: xVals }], counted: fact }, T ? { col: xCol } : null),
        ];
        const lefts = leftMissing > 0 ? [{ column: yName, n: leftMissing, one: fact.one, many: fact.many, text: [] }] : [];
        return {
          ok: true, own: true, title: word(a.title),
          given: gCol >= 0 ? bare(cols[gCol].name) : '',
          xTitle: xName + (xUnit ? ' (' + xUnit + ')' : ''),
          groupCol: gCol,
          grouped: false,
          counted: fact,
          measures,
          skipped: [],
          lefts,
          relate: {
            xCol, yCol, xName, xUnit, yName, yUnit,
            groupCol: gCol,
            groupName: gCol >= 0 ? nameText(gCol) : '',
            groupChoices,
            numChoices, allRows,
            showLine: relMeta ? relMeta.showLine !== false : (word(a.planned) === 'regression'),
            showBand: relMeta ? relMeta.showBand !== false : true,
            rows,
          },
          ...living(info, measures),
          ...checked(a.figure, info, measures),
          paired: false,
          planned: word(a.planned) || 'regression',
        };
      }
    }
    const tcMeta = isRec(sheetRec.timeCourse) ? sheetRec.timeCourse : null;
    const tcCols = tcMeta && Array.isArray(tcMeta.cols)
      ? tcMeta.cols.filter(j => Number.isInteger(j) && j >= 0 && j < cols.length)
      : ((sheetRec.layout === 'wide' && (sheetRec.paired === true || sheetRec.differs === 'when' || a.paired === true || ['rmanova', 'friedman', 'logrmanova'].includes(word(a.planned))) && Array.isArray(w.measures) && w.measures.length >= 3) ? w.measures.slice() : []);
    if (tcCols.length >= 3) {
      const numRe = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
      const leftWhole = new Set(), leftCell = new Set();
      for (const q of Array.isArray(sheetRec.left) ? sheetRec.left : []) {
        if (!isRec(q) || !Number.isInteger(q.row)) continue;
        if (q.col === undefined || q.col === null) leftWhole.add(q.row);
        else leftCell.add(q.row + ',' + q.col);
      }
      const nRows = Math.max(...tcCols.map(j => (cols[j].cells || []).length));
      const tcSet = new Set(tcCols);
      const groupChoices = [];
      for (let j = 0; j < cols.length; j++) {
        if (tcSet.has(j)) continue;
        const vals = (cols[j].cells || []).slice(0, nRows).map(v => (v === null || v === undefined ? '' : String(v).trim())).filter(Boolean);
        if (vals.length < 4) continue;
        if (vals.every(v => numRe.test(v))) continue;
        const uniq = [...new Set(vals)];
        if (uniq.length >= 2 && uniq.length <= 20 && uniq.length <= 0.5 * vals.length) {
          groupChoices.push({ col: j, name: nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)) });
        }
      }
      groupChoices.sort((a, b) => (/^(sex|gender)$/i.test(b.name) ? 1 : 0) - (/^(sex|gender)$/i.test(a.name) ? 1 : 0));
      const gCol = tcMeta && Number.isInteger(tcMeta.group) && tcMeta.group >= -1 && tcMeta.group < cols.length
        ? tcMeta.group
        : (w.group >= 0 && !tcSet.has(w.group) ? w.group : (groupChoices.length ? groupChoices[0].col : -1));
      const rows = [];
      let totalObs = 0;
      const tcLefts = [];
      const ledOut = ledgerMarked(tcCols[0], gCol, tcCols.concat(groupChoices.map(c => c.col), gCol >= 0 ? [gCol] : []));
      for (let r = 0; r < nRows; r++) {
        if (leftWhole.has(r) || (ledOut && ledOut.has(r))) continue;
        const vals = tcCols.map(j => {
          if (leftCell.has(r + ',' + j)) return null;
          const sv = String(cols[j].cells[r] == null ? '' : cols[j].cells[r]).trim();
          if (!sv || !numRe.test(sv)) return null;
          const nv = Number(sv);
          return Number.isFinite(nv) ? nv : null;
        });
        if (!vals.some(v => v !== null)) continue;
        /* honour group-cell exclusions across the active split column and alternate split columns without dropping rows needed by other splits */
        const gvals = {};
        for (const gc of groupChoices) gvals[gc.col] = leftCell.has(r + ',' + gc.col) ? '' : String(cols[gc.col].cells[r] == null ? '' : cols[gc.col].cells[r]).trim();
        if (gCol >= 0 && !(gCol in gvals)) gvals[gCol] = leftCell.has(r + ',' + gCol) ? '' : String(cols[gCol].cells[r] == null ? '' : cols[gCol].cells[r]).trim();
        if (gCol >= 0 && leftCell.has(r + ',' + gCol)) {
          tcLefts.push({ column: bare(cols[gCol].name), row: r + 1, n: 1, one: subject.one || 'row', many: subject.many || 'rows', text: [] });
        }
        rows.push({ vals, g: gvals });
      }
      const eligRows = gCol >= 0 ? rows.filter(q => q.g[gCol]) : rows;
      totalObs = eligRows.reduce((acc, q) => acc + q.vals.filter(v => v !== null).length, 0);
      if (eligRows.length >= 2 && totalObs >= 3) {
        const categories = tcCols.map(j => nameText(j) || bare(cols[j].name) || ('Column ' + (j + 1)));
        const split = splitTimeCats(categories);
        if (new Set(tcCols.map(unitText)).size > 1) return no('figure_units');
        const units = [...new Set(tcCols.map(j => unitText(j)).filter(Boolean))];
        const yUnit = units.length === 1 ? units[0] : '';
        const yName = inferMeasureWord(info, tcCols, a.measure, yUnit) || (yUnit ? root.TALLY_T.tr('Measurement') : root.TALLY_T.tr('Value'));
        const fact = { level: 'one', n: eligRows.length, rows: eligRows.length, averaged: false, column: '', one: subject.one || '', many: subject.many || '' };
        const gLevels = gCol >= 0 ? [...new Set(eligRows.map(q => q.g[gCol]).filter(Boolean))] : [];
        const realGroups = gLevels.length >= 2
          ? gLevels.map(gn => ({ name: gn, values: eligRows.filter(q => q.g[gCol] === gn).flatMap(q => q.vals.filter(v => v !== null)) }))
          : [{ name: yName, values: eligRows.flatMap(q => q.vals.filter(v => v !== null)) }];
        const dayCounts = tcCols.map((j, idx) => ({ name: categories[idx], n: eligRows.filter(q => q.vals[idx] !== null).length }));
        const measures = [{ id: 'm0', name: yName, unit: yUnit, groups: realGroups, counted: fact }];
        return {
          ok: true, own: true, title: word(a.title),
          given: gCol >= 0 ? bare(cols[gCol].name) : '',
          xTitle: isRec(a.figure) && typeof a.figure.x === 'string' && a.figure.x ? a.figure.x : (split.xLabel || root.TALLY_T.tr('Timepoint')),
          groupCol: gCol,
          grouped: gCol >= 0,
          counted: fact,
          measures,
          skipped: [],
          lefts: tcLefts,
          timeCourse: {
            cols: tcCols,
            categories,
            tickLabels: split.tickLabels,
            xLabel: split.xLabel || root.TALLY_T.tr('Timepoint'),
            yName,
            yUnit,
            groupCol: gCol,
            groupName: gCol >= 0 ? nameText(gCol) : '',
            groupChoices,
            dayCounts,
            errorBar: tcMeta && tcMeta.errorBar ? tcMeta.errorBar : 'ci95',
            showIndiv: !!(tcMeta && tcMeta.showIndiv),
            rows,
          },
          ...living(info, measures),
          ...checked(a.figure, info, measures),
          paired: true,
          planned: word(a.planned) || 'rmanova',
        };
      }
    }
    /* wide paired/repeated columns (e.g. Before / After / Week 2) and long date-grouped repeated sheets:
       route through handover's pairedFamily so the Figures page draws them cleanly instead of failing */
    const widePaired = sheetRec.layout === 'wide' && w.measures.length >= 2 && (sheetRec.paired === true || sheetRec.differs === 'when' || a.paired === true);
    const dateCol = Array.isArray(labels.cols) ? labels.cols.findIndex(c => isRec(c) && c.role === 'date') : -1;
    /* only when a unit is measured more than once: some id repeats across rows; a dated log with one row per id stays independent samples */
    const idsRepeat = w.id >= 0 && Array.isArray(cols[w.id] && cols[w.id].cells) && (() => { const seen = new Set(); return cols[w.id].cells.some(v => { const k = v === null || v === undefined ? '' : String(v).trim(); if (k === '') return false; if (seen.has(k)) return true; seen.add(k); return false; }); })();
    const longDatePaired = !w.wide && !widePaired && w.group < 0 && dateCol >= 0 && idsRepeat;
    const sideBySide = w.wide || widePaired;
    const pairedLabels = widePaired && sheetRec.paired !== true ? Object.assign({}, labels, { sheet: Object.assign({}, sheetRec, { paired: true }) }) : labels;
    /* groups side by side are one measure; else every measure column is one, each handed over by its own name */
    const wanted = sideBySide ? [{ id: 'm0', col: w.measures[0], name: word(a.measure) || root.TALLY_T.tr('Value'), unit: unitText(w.measures[0]) }]
      : w.measures.map(j => ({ id: 'm' + j, col: j, name: nameText(j), unit: unitText(j), ask: cols[j].name }));
    const grouped = sideBySide || longDatePaired || w.group >= 0;
    const isPaired = a.paired === true || widePaired || longDatePaired;
    const gcol = w.group >= 0 ? w.group : longDatePaired ? dateCol : -1;
    const measures = [];
    const skipped = [], lefts = [];
    let first = null, unit = null, some = false, twoNames = null;
    for (const m of wanted) {
      /* paired/repeated layouts use pairedFamily ('rmanova' handles 2+ conditions and aligns units);
         otherwise 'anova' and 'onesample' hand unit means, never raw rows */
      const usePaired = widePaired || longDatePaired || (a.paired === true && w.group >= 0 && w.id >= 0);
      let b = H.build({ cols, labels: pairedLabels, engine: a.engine, chosen: { id: usePaired ? 'rmanova' : grouped ? 'anova' : 'onesample', factors: 'one' }, options: Object.assign(m.ask === undefined ? {} : { measure: m.ask }, grouped ? {} : { value: 0 }) });
      if (isPaired && !usePaired) return no('figure_pairs');
      if (usePaired && !b.ok) return b;
      /* a column that cannot be drawn is never left out silently: it is kept with its reason, and the page names it */
      const skip = r => { skipped.push({ column: String(cols[m.col].name === undefined || cols[m.col].name === null ? '' : cols[m.col].name).slice(0, 120), reason: r.reason, detail: r.detail }); };
      /* a column with nothing typed in it is said as that, not as a group with none to count */
      const bare0 = !sideBySide && cols[m.col].cells.every(v => v === null || v === undefined || String(v).trim() === '');
      if (!b.ok) { first = first || (bare0 ? null : b); skip(bare0 ? no('no_values') : b); continue; }
      if (isPaired && (!Array.isArray(b.input) || b.input.length < 2 ||
          b.input.some(g => !Array.isArray(g.values) ||
            g.values.length !== b.input[0].values.length ||
            !Array.from(g.values).every(Number.isFinite)))) return no('figure_pairs');
      /* a two-way test keeps both factors: one bar for every combination, never silently falling back to one-factor groups or dropping empty cells */
      let cells = null;
      if (TWOWAY.includes(word(a.planned)) && grouped && !sideBySide && !isPaired && gcol >= 0) {
        const lab2 = H.withSecond ? H.withSecond(pairedLabels, { cols: (Array.isArray(info) ? info : []).map(x => ({ info: x })) }) : pairedLabels;   /* the second factor as the person labelled it (a column that holds a group), as the Result reads it */
        const b2 = H.build({ cols, labels: lab2, engine: a.engine, chosen: { id: 'twoway', factors: 'two' }, options: Object.assign(m.ask === undefined ? {} : { measure: m.ask }, {}) });
        const inp = b2.ok && b2.input, nm = b2.ok && b2.columns && b2.columns.names;
        if (!inp || !Array.isArray(inp.by) || !Array.isArray(inp.factor) || !Array.isArray(inp.response) || inp.by.length !== inp.response.length || inp.factor.length !== inp.response.length || !Array.isArray(nm) || nm.length !== 2) {
          const r = no('twoway_factors_missing', { measure: m.name }); first = first || r; skip(r); continue;
        }
        const lv = x => [...new Set(x.map(String))], A = lv(inp.factor), B = lv(inp.by), out = [], missingCells = [];
        if (A.length < 2 || B.length < 2) {
          const r = no('twoway_factors_missing', { measure: m.name }); first = first || r; skip(r); continue;
        }
        for (const x of A) for (const y of B) {
          const v = []; inp.response.forEach((r, i) => { if (String(inp.factor[i]) === x && String(inp.by[i]) === y && Number.isFinite(r)) v.push(r); });
          const cellName = (T && gcol >= 0 ? N.group(T, gcol, x, control) : x) + ' ' + y;
          if (v.length) out.push({ name: cellName, values: v });
          else missingCells.push(cellName);
        }
        if (missingCells.length) {
          const r = no('group_without_values', { group: missingCells.join(', '), measure: m.name }); first = first || r; skip(r); continue;
        }
        if (out.length < 2) {
          const r = no('twoway_factors_missing', { measure: m.name }); first = first || r; skip(r); continue;
        }
        cells = out; twoNames = nm.map(bare);
      }
      const groups = cells || (Array.isArray(b.input) ? b.input : [b.input]).map(g => Object.assign({ name: T && grouped && !sideBySide && gcol >= 0 ? N.group(T, gcol, String(g.name), control) : String(g.name), values: g.values.filter(Number.isFinite) }, T && grouped && !sideBySide && gcol >= 0 ? { value: String(g.name) } : null));
      if (!groups.length || groups.every(g => !g.values.length)) { skip(no('no_values')); continue; }
      some = true;
      /* a group with no value left cannot be drawn as a group of none: it is named, never dropped silently */
      const none = groups.find(g => !g.values.length);
      if (none) { const r = no('group_without_values', { group: none.name, measure: m.name }); first = first || r; skip(r); continue; }
      const u = b.unit, ucol = b.columns.unit, said = words(ucol);
      const fact = { level: u.level, n: u.n, rows: u.rows, averaged: u.n < u.rows, column: u.column === null ? '' : bare(u.column), one: said.one || (u.level === 'one' && !(u.n < u.rows) ? subject.one : bare(u.column || '').toLowerCase()), many: said.many || (u.level === 'one' && !(u.n < u.rows) ? subject.many : '') };
      unit = unit || fact;
      measures.push(Object.assign({ id: m.id, name: m.name, unit: m.unit, groups, counted: fact }, T && !sideBySide ? { col: m.col } : null));   /* col: the sheet column its title is written back to (names.js) */
      /* units left out because a value is missing (the hand-over counts them; "NA", "n/a", "-" and "." are read as missing): said under the figure, never silently */
      if (u.leftMissing > 0) lefts.push({ column: bare(cols[m.col].name), n: u.leftMissing, one: fact.one, many: fact.many, text: u.leftMissingText || [] });
    }
    if (!measures.length) return Object.assign(first ? no(first.reason, first.detail) : no(some ? 'nothing_to_draw' : 'empty'), wanted.length && skipped.length ? { skipped: sideBySide ? [] : skipped } : {});
    return {
      ok: true, own: true, title: word(a.title),
      given: twoNames ? twoNames.join(' ' + root.TALLY_T.tr('and') + ' ') : grouped && !sideBySide && gcol >= 0 ? bare(cols[gcol].name) : '',
      factors: twoNames || undefined,
      /* the x axis title: the group/date column's title, with its unit (names.js); '' when the groups are columns side by side */
      xTitle: isRec(a.figure) && typeof a.figure.x === 'string' && a.figure.x ? a.figure.x : twoNames ? twoNames.join(' ' + root.TALLY_T.tr('and') + ' ') : T && grouped && !sideBySide && gcol >= 0 ? N.given(T, gcol) : '', groupCol: grouped && !sideBySide ? gcol : -1,   /* the x title as checked in the panel (C18) */
      grouped, counted: unit, measures, skipped, lefts, ...living(info, measures), ...checked(a.figure, info, measures), paired: isPaired, planned: word(a.planned),   /* the registry id of the test the Result used ('' when none is known) */
    };
  }

  /* the study of an open project, as the Figures page and the report both draw it: the silkworm example while its datasheet is still the
     example's own, cell for cell, else the project's own sheet. t: the datasheet's table; engine: the loaded engine (unit means). null when none can be drawn. */
  /* the planned test is a paired one (the family registry's input kind): the figure then joins each unit's readings and draws no Welch bracket */
  function plannedId(p) { const id = p && p.result && p.result.planned && p.result.planned.id; return typeof id === 'string' ? id : ''; }
  function pairedTest(p) {
    const R = root.TallyResultFamilies, id = p && p.result && p.result.planned && p.result.planned.id;   /* planned.test is the display name ("Paired t-test, two-sided"), planned.id the registry's */
    const t = R && typeof R.test === 'function' && typeof id === 'string' ? R.test(id) : null;
    return !!(t && t.input && (t.input.kind === 'paired' || t.input.kind === 'repeated'));
  }
  function forProject(p, t, engine) {
    if (!p || !t) return null;
    const D = root.TallyData, S = root.TallySheet;
    if (p.example === 'silkdiets' && root.TALLY_SILKWORM && S && D) {
      let e = null;
      try { e = D.example(p.example); if (e) S.exampleMeta(e, p.example); } catch { e = null; }
      if (e && D.tableToText(e, ',', { safe: false }) === D.tableToText(t, ',', { safe: false })) return root.TALLY_SILKWORM;
    }
    if (!root.TallyHandover || !t.meta) return null;
    const cols = euroCols(t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })));
    let rawPlotSpec = t.meta.labels && t.meta.labels.sheet && t.meta.labels.sheet.plotSpec
      ? t.meta.labels.sheet.plotSpec
      : (!p.result && t.meta.labels && t.meta.labels.sheet && t.meta.labels.sheet.chosenPlotSpec ? t.meta.labels.sheet.chosenPlotSpec : null);
    /* If user opens Figures directly on a pasted multi-day dataset (e.g. Day 1..Day 8 + Sex) with no analysis yet,
       auto-build a figure-only timeCourse growth curve instead of falling back to one arbitrary single day */
    if (!rawPlotSpec && !p.result && !(t.meta.labels && t.meta.labels.sheet && t.meta.labels.sheet.timeCourse)) {
      const TIME_AUTO_RE = /^(day|d|wk|week|hr|hour|hrs|min|mins|month|mo|yr|year|t|time|tp|visit|session|stage|instar|point|timepoint)[\s._#-]*\d+/i;
      const numRe0 = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
      const tcAuto = [], grpAuto = [];
      for (let j = 0; j < cols.length; j++) {
        const vals = (cols[j].cells || []).map(v => String(v ?? '').trim()).filter(Boolean);
        if (vals.length < 2) continue;
        const nNum = vals.filter(v => numRe0.test(v)).length;
        if (nNum >= Math.max(2, vals.length * 0.8) && TIME_AUTO_RE.test(bare(cols[j].name))) tcAuto.push(j);
        else if (nNum < vals.length * 0.5) {
          const uniq = new Set(vals);
          const nm = bare(cols[j].name);
          if (uniq.size >= 2 && uniq.size <= 20 && uniq.size <= 0.5 * vals.length && !/\b(status|note|notes|comment|reason|fate)\b/i.test(nm)) {
            grpAuto.push({ j, isSex: /^(sex|gender)$/i.test(nm) || [...uniq].every(u => /^(f|m|female|male|females|males|♀|♂)$/i.test(u)) });
          }
        }
      }
      if (tcAuto.length >= 3) {
        grpAuto.sort((a, b) => (b.isSex ? 1 : 0) - (a.isSex ? 1 : 0));
        rawPlotSpec = { mode: 'timecourse', cols: tcAuto, group: grpAuto.length ? grpAuto[0].j : -1, paired: true, figureOnly: true };
      }
    }
    const rawTogether = t.meta.labels && t.meta.labels.sheet && typeof t.meta.labels.sheet.together === 'boolean' ? t.meta.labels.sheet.together : undefined;
    const baseLabels = root.TallyHandover.forSheet(t.meta);
    if (rawPlotSpec && rawPlotSpec.figureOnly === true) {
      const sheetLeft = t.meta.labels && t.meta.labels.sheet && Array.isArray(t.meta.labels.sheet.left) ? t.meta.labels.sheet.left : [];
      const mergedLeft = sheetLeft.concat(Array.isArray(baseLabels.sheet && baseLabels.sheet.left) ? baseLabels.sheet.left : []);
      baseLabels.sheet = Object.assign({}, baseLabels.sheet, { left: mergedLeft, plotSpec: rawPlotSpec }, rawTogether !== undefined ? { together: rawTogether } : {});
    }
    return fromSheet({ cols, labels: baseLabels, plotSpec: rawPlotSpec, info: Array.isArray(t.meta.cols) ? t.meta.cols.map(c => c && c.info) : [],
      paired: pairedTest(p), planned: rawPlotSpec && rawPlotSpec.figureOnly === true ? 'figure_only' : plannedId(p),
      subject: p.plan && p.plan.answers && (p.plan.answers.subject || String(p.plan.answers.org || '').trim()) && root.TallyPlan && root.TallyPlan.subj ? root.TallyPlan.subj(p.plan.answers) : undefined,
      table: t, control: root.TallyNames && p.plan ? root.TallyNames.controlOf(p.plan.answers) : '',
      title: p.title, figure: t.meta.figure, measure: p.plan && p.plan.answers ? p.plan.answers.measure : undefined, engine: engine && typeof engine.unitRows === 'function' ? engine : undefined });
  }

  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  NS.study = { fromSheet, forProject, pairedTest, cellNumbers };
})(typeof window !== 'undefined' ? window : globalThis);
