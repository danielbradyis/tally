/* Tally figure page, the graph table (job figure-fix, 5 Dec 2026; spec "Figures", TF-G-1 to TF-G-5 and table 4.3.4).
   For the analysis's design and data, which graphs are best (the first is the default), which work but show less,
   and which do not fit, each of the last two with one plain sentence saying why. No screen code; tested in Node.
   Sources: table 4.3.4 of tally/docs/design/2026-11-12 Figures (specification).md, and for the values-per-group
   limits tally/docs/research/2026-11-12 figures/graph-choice/Which graph when.md, section 2. Where the spec gives no
   place for a graph in a row, the graph is put in "works, but shows less" (the safe choice) and marked `flag`, and
   docs/jobs/figure-fix-2026-12-05/NOTES.md lists it for a decision.
   NS.graphTable:
   - CHOICES: id -> { name, d }: what each choice writes into the panel's description (null deletes a key);
   - rowOf(study) -> the row id; tiers(study, measure) -> { row, best: [id], less: [{ id, why }], unfit: [{ id, why }] };
   - choiceOf(d, row) -> the choice id a description shows; apply(d, id) -> d with the choice laid on (the rest kept);
   - defaultFor(study, measure) -> the first best choice id.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const N_ = (root.TALLY_T && root.TALLY_T.N_) || (text => text);
  const NS = root.TallyFigurePage = root.TallyFigurePage || {};

  /* what each choice draws: a figures-module graph and the keys that make it this choice; a key another graph does not use
     (unitLines, average) stays in the record, so it comes back when the person switches back (TF-G-5) */
  const CHOICES = {
    dots: { name: N_('Dots with mean and 95% CI'), d: { graph: 'dots', unitLines: null, average: null } },
    median: { name: N_('Dots with median and quartiles'), d: { graph: 'dots', unitLines: null, average: 'median' } },
    lines: { name: N_('Joined dots with mean and 95% CI'), d: { graph: 'dots', unitLines: true, average: null } },
    linesMedian: { name: N_('Joined dots with median and quartiles'), d: { graph: 'dots', unitLines: true, average: 'median' } },
    pairs: { name: N_('Before-and-after lines'), d: { graph: 'pairs' } },
    box: { name: N_('Box and dots'), d: { graph: 'box' } },
    violin: { name: N_('Violin and dots'), d: { graph: 'violin' } },
    diff: { name: N_('Difference with its 95% CI'), d: { graph: 'diff' } },
    bardots: { name: N_('Bar of means with dots'), d: { graph: 'bardots' } },
    bar: { name: N_('Bar of means alone'), d: { graph: 'bar' } },
    hist: { name: N_('Histogram'), d: { graph: 'hist' } },
    pie: { name: N_('Pie'), d: { graph: 'pie' } },
    scatter: { name: N_('Scatter'), d: { graph: 'scatter' } },
    fit: { name: N_('Scatter with fitted line and 95% band'), d: { graph: 'fit' } },
    curve: { name: N_('Dose curve'), d: { graph: 'curve' } },
  };
  /* the short title under a tile of the picker (Daniel, 4 Dec 2026: a ranked grid, only the short title under each tile) */
  const SHORT = {
    dots: N_('Dots'), median: N_('Dots, median'), lines: N_('Joined dots'), linesMedian: N_('Joined, median'), pairs: N_('Before, after'),
    box: N_('Box'), violin: N_('Violin'), diff: N_('Difference'), bardots: N_('Bar, dots'), bar: N_('Bar'), hist: N_('Histogram'),
    pie: N_('Pie'), scatter: N_('Scatter'), fit: N_('Scatter, fit'), curve: N_('Dose curve'),
  };
  /* the reasons, shortened from table 4.3.4 (row in brackets) or the research file where the table gives none */
  const W = {
    violinFew: N_('The outline is unreliable with fewer than about 20 values per group.'),            // row 1
    barZero: N_('A bar suggests a total counted from zero.'),                                         // row 1
    histRagged: N_('A histogram looks ragged with fewer than about 100 values.'),                     // research, histogram
    barAlone: N_('Hides how many values there are and how they spread.'),                             // rows 1 to 17, W15, PB
    noneTwice: N_('No one was measured in more than one group.'),                                     // row 1
    twoNumbers: N_('Needs two numbers for each one measured.'),                                       // row 1
    notParts: N_('The values are not parts of a whole.'),                                             // row 1
    hidesWho: N_('Hides which values belong to the same one; the paired change is not shown.'),       // row 2, CF05
    diffOnly: N_('Shows only the differences, not the values.'),                                      // row 2
    pairingLost: N_('Each one was measured twice; drawn apart, the pairing is lost.'),                // row 2
    boxMeans: N_('Shows medians and quartiles; the test compared means.'),                            // flag: rows 3, 8 give no reason
    lineNoOrder: N_('A line joins groups that have no order.'),                                       // row 3, G9
    ranksMean: N_('Shows means; the test used ranks.'),                                               // row 11
    trendNotTested: N_('No trend was tested.'),                                                       // row 3
    notAmounts: N_('The groups are not amounts.'),                                                    // flag: rows 1 to 3 (scatter needs numbers)
    curveApart: N_('Shows each amount apart; the fitted curve is not drawn.'),                        // row 17
    straightDose: N_('A straight line does not follow a dose curve.'),                                // flag: row 17 gives none
    pointsOnly: N_('Points only; the fitted curve is not drawn.'),                                    // flag: row 17 gives none
    lineImplies: N_('A fitted line implies one predicts the other.'),                                 // row 15
    noGroups: N_('There are no groups to compare.'),                                                  // row 15
    noBand: N_('Without the band, how sure the line is cannot be seen.'),                             // row 15b
    boxFew: N_('With fewer than 5 values per group, a box means little.'),                            // research, box
    shapeFew: N_('With fewer than 10 values per group, the shape shows bumps that are not there.'),   // research, violin and histogram
    cannotFit: N_('A curve cannot be fitted to these data.'),
  };
  /* rows of table 4.3.4 the figure page reaches; spec: the row number; tests: the planned test ids that lead here */
  const ROWS = {
    two: { spec: '1', best: ['dots', 'box'],
      less: [['violin', W.violinFew], ['bardots', W.barZero], ['diff', W.diffOnly], ['hist', W.histRagged]],
      unfit: [['bar', W.barAlone], ['lines', W.noneTwice], ['pairs', W.noneTwice], ['scatter', W.twoNumbers], ['fit', W.twoNumbers], ['curve', W.notAmounts], ['pie', W.notParts]] },
    paired: { spec: '2', best: ['lines', 'pairs'],
      less: [['dots', W.hidesWho], ['diff', W.diffOnly], ['box', W.hidesWho, 'flag'], ['violin', W.hidesWho, 'flag'], ['hist', W.hidesWho, 'flag']],
      unfit: [['bardots', W.pairingLost], ['bar', W.pairingLost], ['scatter', W.twoNumbers], ['fit', W.twoNumbers], ['curve', W.notAmounts], ['pie', W.notParts]] },
    pairedRank: { spec: '2, medians (TF-G-2)', best: ['linesMedian', 'pairs'],
      less: [['median', W.hidesWho], ['diff', W.ranksMean], ['box', W.hidesWho, 'flag'], ['violin', W.hidesWho, 'flag'], ['hist', W.hidesWho, 'flag']],
      unfit: [['bardots', W.pairingLost], ['bar', W.pairingLost], ['scatter', W.twoNumbers], ['fit', W.twoNumbers], ['curve', W.notAmounts], ['pie', W.notParts]] },
    three: { spec: '3', best: ['dots'],
      less: [['box', W.boxMeans, 'flag'], ['violin', W.violinFew], ['bardots', W.barZero], ['diff', W.diffOnly], ['hist', W.histRagged, 'flag'], ['curve', W.trendNotTested]],
      unfit: [['bar', W.barAlone], ['lines', W.lineNoOrder], ['pairs', W.noneTwice], ['scatter', W.twoNumbers], ['fit', W.twoNumbers], ['pie', W.notParts]] },
    rank: { spec: '10 and 11, medians (TF-G-2)', best: ['median', 'box'],
      less: [['dots', W.ranksMean], ['violin', W.violinFew, 'flag'], ['bardots', W.barZero], ['diff', W.ranksMean, 'flag'], ['hist', W.histRagged, 'flag']],
      unfit: [['bar', W.barAlone], ['lines', W.noneTwice], ['pairs', W.noneTwice], ['scatter', W.twoNumbers], ['fit', W.twoNumbers], ['curve', W.notAmounts], ['pie', W.notParts]] },
    relate: { spec: '15', best: ['scatter'],
      less: [['fit', W.lineImplies]],
      unfit: [['dots', W.noGroups], ['box', W.noGroups], ['bar', W.noGroups], ['pie', W.noGroups]] },
    regress: { spec: '15b', best: ['fit'],
      less: [['scatter', W.noBand]],
      unfit: [['dots', W.noGroups], ['box', W.noGroups], ['bar', W.noGroups], ['pie', W.noGroups]] },
    dose: { spec: '17', best: ['curve'],
      less: [['dots', W.curveApart], ['bardots', W.barZero], ['scatter', W.pointsOnly, 'flag'], ['fit', W.straightDose, 'flag'], ['box', W.curveApart, 'flag'], ['violin', W.curveApart, 'flag'], ['hist', W.curveApart, 'flag'], ['diff', W.curveApart, 'flag']],
      unfit: [['pie', W.notParts], ['lines', W.noneTwice], ['pairs', W.noneTwice], ['bar', W.barAlone]] },
  };
  const TESTS = {
    paired: ['pairedt', 'logpairedt'], pairedRank: ['wilcoxon'], rank: ['mannwhitney', 'kruskal'],
    three: ['anova', 'welchanova', 'logwelchanova'], two: ['welch', 'student', 'logwelch'],
    relate: ['pearson', 'spearman'], regress: ['regression'], dose: ['fourpl'],
  };
  function rowOf(study, measure) {
    const id = study && typeof study.planned === 'string' ? study.planned : '';
    for (const [row, ids] of Object.entries(TESTS)) if (ids.includes(id)) return row;
    if (study && study.relate) return 'regress';
    if (study && study.paired === true) return 'paired';
    const m = measure || (study && study.measures && study.measures[0]);
    return m && m.groups && m.groups.length >= 3 ? 'three' : 'two';
  }
  /* a group's name read as an amount: a number, perhaps with a unit after it ("10", "0.5 mM") */
  const amountOf = name => { const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*[^\d\s.,;:]{0,12}\s*$/i.exec(String(name)); return m ? Number(m[1]) : NaN; };
  const amounts = measure => {
    if (!measure || !Array.isArray(measure.groups) || measure.groups.length < 2) return null;
    const names = measure.groups.map(g => String(g.name).trim());
    const values = names.map(amountOf);
    if (!values.every(Number.isFinite)) return null;
    const units = names.map(n => n.replace(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*/i, ''));
    return new Set(units).size === 1 ? values : null;
  };
  /* the smallest group's count */
  const fewest = measure => (measure && measure.groups.length ? Math.min(...measure.groups.map(g => g.values.length)) : 0);

  function tiers(study, measure) {
    const row = rowOf(study, measure), R = ROWS[row];
    const best = R.best.slice(), less = R.less.map(([id, why, flag]) => ({ id, why, flag: !!flag })), unfit = R.unfit.map(([id, why]) => ({ id, why }));
    const move = (id, why) => {   // to "does not fit", with the reason; out of whichever tier holds it
      const b = best.indexOf(id); if (b >= 0) best.splice(b, 1);
      const l = less.findIndex(x => x.id === id); if (l >= 0) less.splice(l, 1);
      const u = unfit.find(x => x.id === id); if (u) u.why = why; else unfit.push({ id, why });
    };
    /* values per group (research file, section 2): a box under 5, a violin or histogram under 10, does not fit */
    const n = fewest(measure);
    if (measure && n < 5) move('box', W.boxFew);
    if (measure && n < 10) { move('violin', W.shapeFew); move('hist', W.shapeFew); }
    /* graphs that need amounts: only where the groups are amounts, and 4PL needs >= 4 positive dose levels */
    const amts = measure && (row === 'three' || row === 'dose') ? amounts(measure) : null;
    if (measure && (row === 'three' || row === 'dose') && !amts) { move('curve', W.notAmounts); if (row === 'dose') { move('scatter', W.notAmounts); move('fit', W.notAmounts); } }
    if (amts && new Set(amts.filter(v => v > 0)).size < 4) move('curve', W.cannotFit);
    if (!best.length) {
      const idx = less.findIndex(x => x.id === 'dots');
      if (idx >= 0) less.splice(idx, 1);
      best.push('dots');
    }   // the dots graph draws any groups
    return { row, best, less, unfit };
  }
  function choiceOf(d, row) {
    const g = (d && d.graph) || 'dots';
    if (g === 'dots') return d.unitLines === true ? (d.average === 'median' ? 'linesMedian' : 'lines') : d.average === 'median' ? 'median' : 'dots';
    return CHOICES[g] ? g : 'dots';
  }
  /* a choice laid on a description: only its own keys change, so size, points, colours, titles and axes stay (TF-G-5) */
  function apply(d, id) {
    const c = CHOICES[id], out = Object.assign({}, d);
    if (!c) return out;
    for (const [k, v] of Object.entries(c.d)) { if (v === null) delete out[k]; else out[k] = v; }
    if (id === 'lines' || id === 'linesMedian') out.points = Object.assign({ spread: 'ties' }, out.points);   // points exactly over their condition, only ties side by side (7 Dec 2026; page-model.js)
    return out;
  }
  const defaultFor = (study, measure) => tiers(study, measure).best[0];
  NS.graphTable = { SHORT, CHOICES, ROWS, TESTS, REASONS: W, rowOf, tiers, choiceOf, apply, defaultFor, amountOf, amounts };
})(typeof window !== 'undefined' ? window : globalThis);
