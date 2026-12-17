// Shared helpers of the multiplicity tests.
import { readFileSync } from 'node:fs';
export const ref = JSON.parse(readFileSync(new URL('reference.json', import.meta.url), 'utf8'));
export const maxDiff = (got, want) => want.reduce((w, v, i) => Math.max(w, Math.abs(got[i] - v)), 0);
// seeded random families for the invariants (mulberry32); some values rounded to make ties, some 0 and 1
export function families(count, seed = 7) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [];
  for (let f = 0; f < count; f++) {
    const m = 1 + Math.floor(rnd() * 40), kind = f % 4;
    out.push(Array.from({ length: m }, () => {
      const u = rnd();
      if (kind === 1) return Math.round(u * 20) / 20;          // ties, including 0 and 1
      if (kind === 2) return u ** 6;                             // many small values
      if (kind === 3 && rnd() < 0.1) return rnd() < 0.5 ? 0 : 1; // exact 0 and 1
      return u;
    }));
  }
  return out;
}
// invariants every adjustment keeps
export function invariantFaults(p, adj) {
  const bad = [];
  adj.forEach((v, i) => {
    if (!(v >= 0 && v <= 1)) bad.push(`adjusted[${i}] = ${v} outside [0, 1]`);
    if (v < p[i] - 1e-15) bad.push(`adjusted[${i}] = ${v} below raw ${p[i]}`);
  });
  for (let i = 0; i < p.length; i++) for (let j = 0; j < p.length; j++)
    if (p[i] <= p[j] && adj[i] > adj[j] + 1e-15) bad.push(`not monotone: p ${p[i]} <= ${p[j]} but adjusted ${adj[i]} > ${adj[j]}`);
  return bad;
}
export const BAD_INPUTS = [
  [undefined, 'p_missing'], ['0.1', 'p_missing'], [[], 'p_empty'], [[0.1, NaN], 'p_not_number'], [[0.1, '0.2'], 'p_not_number'],
  [[0.1, null], 'p_not_number'], [[0.1, Infinity], 'p_not_number'], [[-0.01, 0.2], 'p_outside_0_1'], [[1.0001], 'p_outside_0_1'],
];
