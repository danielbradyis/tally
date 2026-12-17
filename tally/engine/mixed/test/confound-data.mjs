// Seeded designs for the identification check (mixed-7): four confounded (a random term whose columns
// lie in the fixed columns, or two random terms with the same partition) and near-confounded controls
// that are identified and must fit. make-confound-refs.R reads the JSON this writes (node confound-data.mjs).
export function rng(seed) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return { rnd, nrm: () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()) };
}
// holders h0..h(H-1), R rows each; arm: one level per holder (confounded) or 3 levels across holders.
function base(seed, H, R, opt = {}) {
  const { rnd, nrm } = rng(seed), d = { y: [], holder: [], arm: [], site: [], x: [], plate: [] };
  const uh = Array.from({ length: H }, () => [0.8 * nrm(), 0.3 * nrm()]), us = Array.from({ length: 4 }, () => 0.6 * nrm());
  for (let h = 0; h < H; h++) for (let r = 0; r < R; r++) {
    const x = r + 0.5 * rnd(), site = 's' + (h % 4), plate = 'p' + ((h * R + r) % 5);
    let arm = opt.armPerHolder ? 'a' + h : 'a' + (h % 3);
    if (opt.stray && h === 0 && r === 0) arm = 'a1';   // near-confounded: one row of holder 0 in another arm
    d.holder.push('h' + h); d.arm.push(arm); d.site.push(site); d.x.push(x); d.plate.push(plate);
    d.y.push(1 + 0.4 * x + uh[h][0] + uh[h][1] * x + us[h % 4] + 0.5 * nrm());
  }
  return d;
}
export function shift(d, by) { return { ...d, x: d.x.map(v => v + by) }; }
export const designs = {
  // confounded
  nestedArm: { data: base(11, 8, 6, { armPerHolder: true }), model: { response: 'y', terms: ['arm'], random: [{ group: 'holder' }] } },
  crossedSite: { data: base(12, 12, 5), model: { response: 'y', terms: ['site'], random: [{ group: 'holder' }, { group: 'site' }] } },
  slopeAliased: { data: base(13, 8, 6), model: { response: 'y', terms: ['x', 'holder', 'holder:x'], random: [{ group: 'holder', intercept: false, slopes: ['x'] }] } },
  sameAsFixedTwoTerms: { data: base(14, 10, 5), model: { response: 'y', terms: ['arm', 'x'], random: [{ group: 'holder' }, { group: ['holder', 'arm'] }] } },
  // identified controls (near-confounded or ordinary)
  nestedStray: { data: base(11, 8, 6, { armPerHolder: true, stray: true }), model: { response: 'y', terms: ['arm'], random: [{ group: 'holder' }] } },
  splitPlot: { data: base(15, 12, 5), model: { response: 'y', terms: ['arm', 'x'], random: [{ group: 'holder' }] } },
  crossedPlate: { data: base(16, 12, 5), model: { response: 'y', terms: ['site', 'x'], random: [{ group: 'holder' }, { group: 'plate' }] } },
  slopeControl: { data: base(17, 10, 6), model: { response: 'y', terms: ['x', 'arm'], random: [{ group: 'holder', slopes: ['x'] }] } },
  // a slope on an uncentred covariate (x + 1000, as a year would be): identified, must fit (review of mixed-7)
  slopeShift: { data: shift(base(17, 10, 6), 1000), model: { response: 'y', terms: ['x', 'arm'], random: [{ group: 'holder', slopes: ['x'] }] } },
  diagShift: { data: shift(base(17, 10, 6), 1000), model: { response: 'y', terms: ['x', 'arm'], random: [{ group: 'holder', slopes: ['x'], covariance: 'diagonal' }] } },
};
// mixed-8: the slope covariate moved by 0, 1e3, 1e5, 1e7 (unstructured and diagonal); make-shift-refs.R reads shift-data.json.
export const SHIFTS = [0, 1e3, 1e5, 1e7];
export const shiftDesigns = Object.fromEntries(SHIFTS.flatMap(by => [
  ['un_' + by, { by, data: shift(base(17, 10, 6), by), model: designs.slopeShift.model }],
  ['dg_' + by, { by, data: shift(base(17, 10, 6), by), model: designs.diagShift.model }],
]));
if (import.meta.url === `file://${process.argv[1]}`) {
  const { writeFileSync } = await import('node:fs');
  const out = {}; for (const [k, v] of Object.entries(designs)) out[k] = v.data;
  writeFileSync(new URL('confound-data.json', import.meta.url), JSON.stringify(out));
  const sh = {}; for (const [k, v] of Object.entries(shiftDesigns)) sh[k] = { by: v.by, ...v.data };
  writeFileSync(new URL('shift-data.json', import.meta.url), JSON.stringify(sh));
}
