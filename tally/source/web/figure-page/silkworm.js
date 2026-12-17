/* The silkworm diets study, the example for the first trial (tally/docs/mockups/shared-example-silkworm-2026-11-22/
   EXAMPLE.md; rows copied from figure-style-compare-2026-11-19/src/silkworm-example.csv). Three diets, 18 larvae
   reared alone, one row each. Only the rows are kept here: every mean, interval and P value is worked out from them.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const N_ = root.TALLY_T.N_ || (text => text);   // marks words made at load (office/i18n/README.md); translated where shown
  const rows = [
    ['W01', 'Leaf', 1.721, 0.193], ['W02', 'Leaf', 1.686, 0.247], ['W03', 'Leaf', 1.779, 0.229], ['W04', 'Leaf', 1.868, 0.231], ['W05', 'Leaf', 1.655, 0.179], ['W06', 'Leaf', 1.854, 0.231],
    ['W07', 'Blend', 1.712, 0.278], ['W08', 'Blend', 1.812, 0.247], ['W09', 'Blend', 1.716, 0.273], ['W10', 'Blend', 1.794, 0.28], ['W11', 'Blend', 1.703, 0.263], ['W12', 'Blend', 1.601, 0.25],
    ['W13', 'Pellet', 1.694, 0.271], ['W14', 'Pellet', 1.843, 0.284], ['W15', 'Pellet', 1.914, 0.269], ['W16', 'Pellet', 1.766, 0.305], ['W17', 'Pellet', 1.814, 0.245], ['W18', 'Pellet', 1.679, 0.271],
  ];
  const groups = ['Leaf', 'Blend', 'Pellet'];
  const by = f => groups.map(g => ({ name: g, values: rows.filter(r => r[1] === g).map(f) }));
  root.TALLY_SILKWORM = {
    title: N_('Silkworm diets'),
    subject: N_('silkworm larvae'), on: N_('on three diets'), unit: N_('larva'), units: N_('larvae'), groupWord: N_('diet'), groupsWord: N_('diets'),
    note: N_('reared alone'),
    measures: [
      { id: 'silk', name: N_('Silk productivity'), unit: '%', define: N_('Silk productivity is silk shell weight as a percentage of cocoon weight.'), groups: by(r => r[3] / r[2] * 100) },
      { id: 'cocoon', name: N_('Cocoon weight'), unit: 'g', groups: by(r => r[2]) },
      { id: 'shell', name: N_('Silk shell weight'), unit: 'g', groups: by(r => r[3]) },
    ],
  };
})(typeof window !== 'undefined' ? window : globalThis);
