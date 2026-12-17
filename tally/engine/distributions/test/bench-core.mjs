// Shared timing code (Node and browser). Time per 10,000 calls, cdf and quantile of each family.
const P = (i) => 0.0001 + 0.9998 * i;
const ARGS = {
  norm_cdf: (i) => [-6 + 12 * i], norm_quantile: (i) => [P(i)],
  t_cdf: (i) => [-8 + 16 * i, 1 + 60 * i], t_quantile: (i) => [P(i), 1 + 60 * i],
  f_cdf: (i) => [0.01 + 12 * i, 1 + 9 * i, 2 + 80 * i], f_quantile: (i) => [P(i), 1 + 9 * i, 2 + 80 * i],
  chi2_cdf: (i) => [0.01 + 80 * i, 1 + 40 * i], chi2_quantile: (i) => [P(i), 1 + 40 * i],
  beta_cdf: (i) => [i, 0.5 + 20 * i, 3], beta_quantile: (i) => [P(i), 0.5 + 20 * i, 3],
  gamma_cdf: (i) => [0.01 + 60 * i, 0.5 + 20 * i, 2], gamma_quantile: (i) => [P(i), 0.5 + 20 * i, 2],
  nct_cdf: (i) => [-4 + 16 * i, 2 + 60 * i, 6 * i], nct_quantile: (i) => [P(i), 2 + 60 * i, 6 * i],
  ncchi2_cdf: (i) => [0.01 + 120 * i, 1 + 40 * i, 50 * i], ncchi2_quantile: (i) => [P(i), 1 + 40 * i, 50 * i],
  ncf_cdf: (i) => [0.01 + 20 * i, 1 + 9 * i, 2 + 80 * i, 30 * i], ncf_quantile: (i) => [P(i), 1 + 9 * i, 2 + 80 * i, 30 * i],
  binom_cdf: (i) => [Math.floor(200 * i), 200, 0.05 + 0.9 * i], binom_quantile: (i) => [P(i), 200, 0.3],
  pois_cdf: (i) => [Math.floor(80 * i), 1 + 40 * i], pois_quantile: (i) => [P(i), 1 + 40 * i],
  nbinom_cdf: (i) => [Math.floor(80 * i), 1 + 20 * i, 0.4], nbinom_quantile: (i) => [P(i), 1 + 20 * i, 0.4],
  hyper_cdf: (i) => [Math.floor(40 * i), 60, 40, 200], hyper_quantile: (i) => [P(i), 60, 40, 200],
};
const N = 10000;
export function bench(m, now) {
  const out = {};
  for (const [name, mk] of Object.entries(ARGS)) {
    const args = Array.from({ length: N }, (_, j) => mk((j + 0.5) / N));
    const f = m[name];
    const once = () => { let s = 0; const t = now(); for (let j = 0; j < N; j++) s += f(...args[j]); return [now() - t, s]; };
    once();
    const times = []; let bad = false;
    for (let r = 0; r < 7; r++) { const [dt, s] = once(); times.push(dt); if (!Number.isFinite(s)) bad = true; }
    times.sort((a, b) => a - b);
    out[name] = { msPer10k: +times[3].toFixed(3), allFinite: !bad };
  }
  return out;
}
