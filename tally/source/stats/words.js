/* Every visible word of the stats page, in one namespaced table (rule: no word outside tr()). British English, no em dashes.
   Words come from the agreed pictures in tally/docs/design/tally-stats-screens-2026-11-19/screens-v2/. */
(function (g) {
  'use strict';
  const W = {
    'stats.brand': 'Tally',
    'stats.tab.sheet': 'Sheet', 'stats.tab.spaces': 'Spaces', 'stats.tab.results': 'Results', 'stats.tab.figures': 'Figures',
    'stats.help': 'Help', 'stats.help.aria': 'Help for this page',
    'stats.untitled': 'Untitled', 'stats.open': 'Open a file',
    'stats.start.cap': 'Start', 'stats.start.title': 'Where would you like to start?',
    'stats.start.plan.h': 'Plan an experiment', 'stats.start.plan.p': 'Before you collect any data.', 'stats.start.plan.s': 'Starts with the planning questions.',
    'stats.start.analyse.h': 'Analyse data I have collected', 'stats.start.analyse.p': 'Tally asks about your experiment, then chooses the test.', 'stats.start.analyse.s': 'Starts with your sheet, then the questions.',
    'stats.start.use.h': 'Use Tally stats', 'stats.start.use.p': 'Pick any test or graph yourself. No questions.', 'stats.start.use.s': 'Starts with your sheet, then Spaces.',
    'stats.start.use.sw': 'stats',
    'stats.empty.title': 'Type your data, or paste it all at once', 'stats.empty.paste': 'Paste your whole data set, title row included',
    'stats.col.title': 'Title', 'stats.col.n': 'Column {n}',
    'stats.sel.label': 'Select:', 'stats.sel.one': 'One cell', 'stats.sel.block': 'Block', 'stats.sel.cells': 'Cell by cell', 'stats.sel.col': 'Column', 'stats.sel.row': 'Row',
    'stats.count.worm': '{n} worm selected', 'stats.count.worms': '{n} worms selected', 'stats.count.row': '{n} row selected', 'stats.count.rows': '{n} rows selected',
    'stats.count.col': ' (column {name})',
    'stats.noun.worm': 'worm', 'stats.noun.worms': 'worms', 'stats.noun.row': 'row', 'stats.noun.rows': 'rows',
    'stats.hdr.name': 'Name', 'stats.hdr.what': 'What it is', 'stats.hdr.unit': 'Unit', 'stats.hdr.holds': 'Holds',
    'stats.hdr.letters': 'Column letters', 'stats.hdr.numbers': 'Row numbers', 'stats.hdr.menu': 'Show in the header', 'stats.hdr.all': 'Show all',
    'stats.holds.code': 'Animal code', 'stats.holds.sex': 'Sex', 'stats.holds.group': 'Group', 'stats.holds.measure': 'Measurement',
    'stats.menu.cell.change': 'Change this number', 'stats.menu.cell.lock': 'Lock', 'stats.menu.cell.leave': 'Leave out', 'stats.menu.cell.note': 'Add a note',
    'stats.menu.cell.copy': 'Copy', 'stats.menu.cell.show': 'Show on graph and figures', 'stats.menu.cell.changes': 'Show changes',
    'stats.menu.many.kept': 'Kept together in', 'stats.menu.many.started': 'Started together', 'stats.menu.many.clones': 'These are clones of one worm',
    'stats.menu.many.related': 'These are related', 'stats.menu.many.leave': 'Leave out of analysis',
    'stats.menu.oneRow.repeat': 'Repeat readings of this worm',
    'stats.menu.blank.h': 'Why is this cell blank?', 'stats.menu.blank.died': 'The larva died', 'stats.menu.blank.welfare': 'The larva reached its welfare end point',
    'stats.menu.blank.lost': 'The sample was lost', 'stats.menu.blank.removed': 'Removed (type why)', 'stats.menu.blank.other': 'Other (type it)', 'stats.menu.blank.unknown': 'I don\'t know',
    'stats.menu.col.h': 'Column {name}: {n} {nouns}', 'stats.menu.col.rename': 'Rename', 'stats.menu.col.unit': 'What is measured and its unit', 'stats.menu.col.holds': 'This column holds',
    'stats.menu.col.fill': 'Fill down', 'stats.menu.col.sort': 'Sort', 'stats.menu.col.add': 'Add a column left or right', 'stats.menu.col.leave': 'Leave the column out', 'stats.menu.col.copy': 'Copy',
    'stats.menu.row.add': 'Add a row above or below', 'stats.menu.row.leave': 'Leave this worm out', 'stats.menu.row.note': 'Add a note', 'stats.menu.row.copy': 'Copy the row',
    'stats.menu.row.show': 'Show on graph and figures', 'stats.menu.row.delete': 'Delete the row',
    'stats.menu.head.n': '{n} {nouns}',
    'stats.card.h': 'Column title', 'stats.card.hn': 'Column title: {name}', 'stats.card.fields': 'Fields in the title', 'stats.card.use': 'Use in label',
    'stats.card.name': 'Name', 'stats.card.measure': 'Measurement', 'stats.card.unit': 'Unit', 'stats.card.label': 'Label on the graph', 'stats.card.ph.name': 'Cocoon weight', 'stats.card.ph.measure': 'weight', 'stats.card.ph.unit': 'g',
    'stats.err.empty': 'This file has no data in it.', 'stats.err.large': 'This file is too large to open here.', 'stats.err.quote': 'This file could not be read: a quotation mark is not closed.',
    'stats.err.read': 'This file could not be opened.', 'stats.err.type': 'Choose a CSV or text file.',
    /* About (licence-fix, 29 Nov 2026): the licence texts are kept word for word */
    'stats.about': 'About', 'stats.about.close': 'Close',
    'stats.about.p': 'Tally, part of Oscail Office: free, open-source programs for scientists.',
    'stats.about.mit': 'MIT License\n\nCopyright (c) 2026 Daniel Brady\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
    'stats.about.lexend': 'The Lexend font: Copyright 2019 The Lexend Project Authors (https://github.com/googlefonts/lexend). This Font Software is licensed under the SIL Open Font License, Version 1.1.',
    'stats.about.others': 'Tally includes other people\'s software under their own licences. THIRD_PARTY_LICENSES.md lists them; THIRD_PARTY_NOTICES.txt holds their licence texts in full, the font licence included. Both files are in Tally\'s install folder.'
  };
  function tr(key, vars) {
    let s = Object.prototype.hasOwnProperty.call(W, key) ? W[key] : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
    return s;
  }
  g.TS = g.TS || {}; g.TS.W = W; g.TS.tr = tr;
})(typeof window !== 'undefined' ? window : globalThis);
