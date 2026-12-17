// Data of job stats-g9-s1 (11 Dec 2026): small seeded sheets for the panel, the instrumental variables and the propensity scores, the same on every run; used by tests/stats-g9s1.test.mjs and
// tests/stats-g9s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
/* a small seeded stream, so every sheet is the same on every run */
export const stream = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const norm = rnd => () => { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
export const r3 = v => Math.round(v * 1000) / 1000;
export const FIRMS = 30, YEARS = 5;
export function panelData(seed = 11, rho = 0.8, effect = 1) {
  const g = norm(stream(seed)), firm = [], year = [], y = [], k = [], l = [];
  for (let i = 0; i < FIRMS; i++) { const a = g(); for (let t = 0; t < YEARS; t++) { const cap = rho * a + g(), lab = g(); firm.push('F' + String(i + 1).padStart(2, '0')); year.push(String(2000 + t)); k.push(r3(cap)); l.push(r3(lab)); y.push(r3(2 + 1.5 * cap + 0.5 * lab + effect * a + 0.5 * g())); } }
  return { firm, year, y, k, l };
}
export function ivData(seed = 5, n = 200) {
  const g = norm(stream(seed)), id = [], y = [], e = [], z1 = [], z2 = [], age = [];
  for (let i = 0; i < n; i++) { const u = g(), a = 25 + Math.floor(15 * stream(seed + i)()), d1 = g(), d2 = g(), edu = 12 + 1.2 * d1 + 0.8 * d2 + 0.8 * u + 0.5 * g(); id.push('P' + String(i + 1).padStart(3, '0')); z1.push(r3(d1)); z2.push(r3(d2)); age.push(String(a)); e.push(r3(edu)); y.push(r3(10 + 1.5 * edu + 0.1 * a + u + g())); }
  return { id, y, e, z1, z2, age };
}
export function psData(seed = 21, n = 160) {
  const g = norm(stream(seed)), u = stream(seed + 1), id = [], grp = [], age = [], sev = [], smoke = [], days = [];
  for (let i = 0; i < n; i++) { const a = 40 + 12 * g(), s = g(), sm = u() < 0.3 ? 1 : 0, p = 1 / (1 + Math.exp(-(0.04 * (a - 40) + 0.6 * s - 0.2))); const t = u() < p; id.push('N' + String(i + 1).padStart(3, '0')); grp.push(t ? 'Drug' : 'Usual care'); age.push(String(Math.round(a))); sev.push(String(r3(s))); smoke.push(String(sm)); days.push(String(r3(10 + 0.1 * (a - 40) + s + (t ? -1 : 0) + g()))); }
  return { id, grp, age, sev, smoke, days };
}
