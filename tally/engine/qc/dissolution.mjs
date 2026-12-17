// Dissolution profile comparison, catalogue 22.15. Moore and Flanner 1996 (f1, f2), FDA 1997 guidance
// "Dissolution testing of immediate release solid oral dosage forms" and EMA 2010 bioequivalence guideline
// Appendix I (preconditions). Plain result objects; bad input gives { error: code }; no screen words.
//   f1 = 100 * sum|R_t - T_t| / sum R_t              f2 = 50 * log10( 100 / sqrt(1 + sum (R_t - T_t)^2 / n) )
// R_t, T_t are the mean percent dissolved at each time point; n is the number of points used (time 0 never counts:
// the caller passes only times above 0). Similar profiles: f2 from 50 to 100 (f1 up to 15 is the companion value).
// Preconditions of plain f2 (a failed one REFUSES plain f2: f2 is null, the checks say which):
//   units:   at least 12 units of each product
//   points:  at least 3 time points used
//   above85: at most one time point where both means are at or above 85 %, unless the plan sets truncateAt85
//            (then points after the first such point are dropped, as FDA 1997, and the checks run on what is left)
//   cv:      CV at the first point at most 20 %, at every later point at most 10 %, both products
// Hooks: the switch to bootstrap f2 (10,000 resamples, 90 % interval) or MSD after a refusal is a sealed,
// data-triggered plan rule; this module only reports `nextStep`. `bootstrapF2` here stays { status: 'not_built' };
// bootstrap f2 is built separately in ../resampling/f2boot.mjs.
// `msd`: plain `dissolution` returns { status: 'not_computed' } (it has no F quantiles); `createDissolution({ dist })`
// (used by createQc) fills it with msd.mjs on the points used by f2 (same truncation), options in `options.msd`
// (its `points` is always replaced by pointsUsed).
import { createMsd } from './msd.mjs';

const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
const cvOf = col => { const s = sd(col); return s === 0 ? 0 : (100 * s) / mean(col); }; // every unit 0 at a time point: CV 0, not 0 / 0
const err = code => ({ error: code });
const okMatrix = (m, nt) => Array.isArray(m) && m.length >= 2 && m.every(r => Array.isArray(r) && r.length === nt && r.every(v => Number.isFinite(v) && v >= 0 && v <= 200));

export function dissolution(ref, test, options = {}) {
  if (!Array.isArray(ref) || !Array.isArray(ref[0])) return err('units_invalid');
  const nt = ref[0].length;
  if (!okMatrix(ref, nt) || !okMatrix(test, nt)) return err('units_invalid');
  const { truncateAt85 = false, minUnits = 12, cvFirst = 20, cvLater = 10, limit85 = 85 } = options;
  const R = Array.from({ length: nt }, (_, j) => ref.map(r => r[j])), T = Array.from({ length: nt }, (_, j) => test.map(r => r[j]));
  const mr = R.map(mean), mt = T.map(mean);
  let used = nt;
  if (truncateAt85) {
    const first = mr.findIndex((v, j) => v >= limit85 && mt[j] >= limit85);
    if (first >= 0) used = first + 1;
  }
  const idx = [...Array(used).keys()];
  const both85 = idx.filter(j => mr[j] >= limit85 && mt[j] >= limit85).length;
  const cvs = idx.map(j => ({ ref: cvOf(R[j]), test: cvOf(T[j]) }));
  const checks = [
    { id: 'units', pass: ref.length >= minUnits && test.length >= minUnits, value: Math.min(ref.length, test.length), limit: minUnits },
    { id: 'points', pass: used >= 3, value: used, limit: 3 },
    { id: 'above85', pass: both85 <= 1, value: both85, limit: 1 },
    { id: 'cv', pass: cvs.every((c, k) => Math.max(c.ref, c.test) <= (k === 0 ? cvFirst : cvLater)), value: Math.max(...cvs.map(c => Math.max(c.ref, c.test))), limit: [cvFirst, cvLater] },
  ];
  const sumR = sum(idx.map(j => mr[j])), sq = sum(idx.map(j => (mr[j] - mt[j]) ** 2));
  const f1 = (100 * sum(idx.map(j => Math.abs(mr[j] - mt[j])))) / sumR;
  const f2all = 50 * Math.log10(100 / Math.sqrt(1 + sq / used));
  const failed = checks.filter(c => !c.pass).map(c => c.id);
  return {
    pointsUsed: used, meanRef: mr.slice(0, used), meanTest: mt.slice(0, used), cv: cvs, checks, truncatedAt85: truncateAt85 && used < nt, rule85: 'both_means_at_or_above_limit',
    f1, f2: failed.length ? null : f2all, f2Unchecked: f2all, refused: failed.length > 0, failedChecks: failed,
    similar: failed.length ? null : f2all >= 50,
    nextStep: failed.length ? 'bootstrap_f2_or_msd' : null,
    bootstrapF2: { status: 'not_built' }, msd: { status: 'not_computed' },
  };
}

export function createDissolution({ dist }) {
  const msd = createMsd({ dist });
  return {
    msd,
    dissolution(ref, test, options = {}) {
      const r = dissolution(ref, test, options);
      if (!r.error) r.msd = msd(ref, test, { ...(options.msd || {}), points: r.pointsUsed });
      return r;
    },
  };
}
