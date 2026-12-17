// Run rules on standardised values z = (x - centre) / sigma (TA-G14-4). Rule sets, each fixed in the plan:
//   'rule1'           1 point beyond 3 sigma only
//   'westernElectric' (the default) WE1 one beyond 3 sigma; WE2 2 of 3 beyond 2 sigma, same side;
//                     WE3 4 of 5 beyond 1 sigma, same side; WE4 8 in a row on one side
//                     (Western Electric Statistical Quality Control Handbook, 1956)
//   'nelson'          N1 one beyond 3 sigma; N2 9 in a row on one side; N3 6 in a row all rising or all
//                     falling; N4 14 in a row alternating up and down; N5 2 of 3 beyond 2 sigma same side;
//                     N6 4 of 5 beyond 1 sigma same side; N7 15 in a row within 1 sigma of the centre;
//                     N8 8 in a row beyond 1 sigma, either side (Nelson 1984, J Qual Technol 16:237)
//   'westgard'        for one control series: 1_2s warning (beyond 2 sigma, information only), 1_3s, 2_2s (two
//                     in a row beyond 2 sigma same side), R_4s (two in a row, one above +2 and one below -2),
//                     4_1s (four in a row beyond 1 sigma same side), 10_x (ten in a row on one side)
//                     (Westgard et al. 1981, Clin Chem 27:493)
// A rule fires at the last point of a window that meets it ('beyond' is strict, a point at the centre
// breaks a run, a run longer than its length fires again at each further point). The 2-of-3 and 4-of-5
// rules need the last point of the window to be one of the counted points. Returns the 0-based indices per
// rule and the signals in time order. These rules are valid on X-bar and individuals charts (symmetric
// normal-theory limits); on range, SD, moving-range and count charts only rule 1 applies.
const SETS = {
  rule1: ['N1'],
  westernElectric: ['WE1', 'WE2', 'WE3', 'WE4'],
  nelson: ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8'],
  westgard: ['1_2s', '1_3s', '2_2s', 'R_4s', '4_1s', '10_x'],
};
export const RULE_SETS = Object.freeze(Object.fromEntries(Object.entries(SETS).map(([k, v]) => [k, Object.freeze(v)])));
export const DEFAULT_RULE_SET = 'westernElectric';

const side = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
const beyond = (z, k) => i => Math.abs(z[i]) > k;

function kOfM(z, i, m, w, k) { // m of w beyond k, same side, last point counted
  if (i < w - 1 || !(Math.abs(z[i]) > k)) return false;
  const s = side(z[i]);
  let c = 0;
  for (let j = i - w + 1; j <= i; j++) if (side(z[j]) === s && Math.abs(z[j]) > k) c++;
  return c >= m;
}
function run(z, i, len, pred) {
  if (i < len - 1) return false;
  for (let j = i - len + 1; j <= i; j++) if (!pred(j)) return false;
  return true;
}
const oneSide = (z, i, len) => run(z, i, len, j => side(z[j]) !== 0 && side(z[j]) === side(z[i]));

function alternating(z, i, len) { // len points, len - 1 steps, each step opposite in sign to the last
  for (let j = i - len + 3; j <= i; j++) if (!((z[j] - z[j - 1]) * (z[j - 1] - z[j - 2]) < 0)) return false;
  return true;
}

const RULES = {
  WE1: (z, i) => Math.abs(z[i]) > 3, N1: (z, i) => Math.abs(z[i]) > 3, '1_3s': (z, i) => Math.abs(z[i]) > 3,
  '1_2s': (z, i) => Math.abs(z[i]) > 2,
  WE2: (z, i) => kOfM(z, i, 2, 3, 2), N5: (z, i) => kOfM(z, i, 2, 3, 2),
  WE3: (z, i) => kOfM(z, i, 4, 5, 1), N6: (z, i) => kOfM(z, i, 4, 5, 1),
  WE4: (z, i) => oneSide(z, i, 8), N2: (z, i) => oneSide(z, i, 9), '10_x': (z, i) => oneSide(z, i, 10),
  N3: (z, i) => i >= 5 && (run(z, i, 6, j => j === i - 5 || z[j] > z[j - 1]) || run(z, i, 6, j => j === i - 5 || z[j] < z[j - 1])),
  N4: (z, i) => i >= 13 && alternating(z, i, 14),
  N7: (z, i) => run(z, i, 15, j => Math.abs(z[j]) < 1),
  N8: (z, i) => run(z, i, 8, j => Math.abs(z[j]) > 1),
  '2_2s': (z, i) => kOfM(z, i, 2, 2, 2),
  R_4s: (z, i) => i >= 1 && ((z[i] > 2 && z[i - 1] < -2) || (z[i] < -2 && z[i - 1] > 2)),
  '4_1s': (z, i) => kOfM(z, i, 4, 4, 1),
};

export function runRules(values, { center, sigma, ruleSet = DEFAULT_RULE_SET } = {}) {
  if (!SETS[ruleSet]) return { error: 'rule_set_unknown' };
  if (!Array.isArray(values) || !values.every(Number.isFinite) || !(sigma > 0) || !Number.isFinite(center)) return { error: 'rules_input_invalid' };
  const z = values.map(v => (v - center) / sigma);
  const rules = {}, signals = [];
  for (const id of SETS[ruleSet]) {
    rules[id] = [];
    for (let i = 0; i < z.length; i++) if (RULES[id](z, i)) { rules[id].push(i); signals.push({ index: i, rule: id, warningOnly: id === '1_2s' }); }
  }
  signals.sort((a, b) => a.index - b.index);
  return { ruleSet, ruleIds: [...SETS[ruleSet]], rules, signals };
}
// One rule at one point, for the run-length Markov chain in arl.mjs (same definitions as runRules).
export const ruleFiresAt = (id, z, i) => RULES[id](z, i);
