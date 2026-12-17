/* What each built-in example says about its columns (the user's own words, as the pictures show them). */
(function (g) {
  'use strict';
  g.TS = g.TS || {};
  g.TS.examples = {
    silkworm: {
      name: 'Silkworm diets', route: 'Diets side by side',
      meta: {
        'Batch': { what: 'repeat', holds: 'group' }, 'Tray': { what: 'group in batch', holds: 'group' },
        'Animal code': { what: 'larva', holds: 'code' }, 'Diet': { what: 'diet given', holds: 'group' },
        'Cocoon weight': { what: 'weight of the cocoon', unit: 'g', holds: 'measure' }, 'Silk shell weight': { what: 'weight of the silk shell', unit: 'g', holds: 'measure' }
      }
    },
    'silkworm-days': {
      name: 'Silkworm growth', route: '',
      meta: {
        'subject': { what: 'larva', holds: 'code' }, 'sex': { what: 'female, male', holds: 'sex' }, 'diet': { what: 'diet given', holds: 'group' },
        'day': { what: 'age', unit: 'day', holds: 'group' }, 'weight_mg': { what: 'weight', unit: 'mg', holds: 'measure' }
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
