// R cross-check 2 for tally/engine/multivariate. References: r2_check.json, made by make_r2_check.R
// (R 4.3.3 stats since the signed values of 2026-11-19, first made with 4.6.2: prcomp, dist, cmdscale, hclust, cophenetic, cutree; vegan not used).
// Loadings, scores and points compared signed, after each axis is turned to R's direction (the sign
// of an axis is arbitrary): the sign of the column's dot product with R's. PCA scores take the sign
// found from the loadings, so loadings and scores must flip together.
// hclust: merges as unordered pairs (R ids converted: -i -> i - 1, step j -> n + j - 1), heights,
// cophenetic distances (from Tally's merges), and cut(k) for k = 2 to 6 against cutree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultivariate, euclidean } from '../multivariate.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r2_check.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mv = createMultivariate({ la, dist: await loadDist() });
// Relative to the largest |value| of the expected block, so values near zero are judged on the block's scale.
const close = (got, want, tol, what, out, scale) => {
  if (Array.isArray(want)) {
    const s = scale ?? Math.max(...want.flat(Infinity).map(Math.abs), 1e-300);
    want.forEach((w, i) => close(got?.[i], w, tol, `${what}[${i}]`, out, s)); return;
  }
  if (!(typeof got === 'number' && Math.abs(got - want) <= tol * (scale ?? Math.abs(want)))) out.push(`${what}: got ${got}, want ${want}`);
};
const signs = (got, want) => want[0].map((_, j) => (want.reduce((a, r, i) => a + r[j] * (got?.[i]?.[j] ?? 0), 0) < 0 ? -1 : 1));
const flip = (M, sg) => M?.map((r) => r.map((v, j) => v * (sg[j] ?? 1)));
function cophenetic(r) {
  const n = r.n, members = Array.from({ length: n }, (_, i) => [i]), C = Array.from({ length: n }, () => new Array(n).fill(0));
  r.merges.forEach((m, t) => {
    for (const i of members[m.a]) for (const j of members[m.b]) C[i][j] = C[j][i] = m.height;
    members[n + t] = members[m.a].concat(members[m.b]);
  });
  return C;
}

for (const c of ref.cases) test(`R ${c.id}`, () => {
  const out = [], e = c.expect, a = c.args;
  if (c.fn === 'pca') {
    const r = mv.pca(a.X, { scale: a.scale });
    close(r.sdev, e.sdev, c.tol, 'sdev', out);
    const sg = signs(r.loadings, e.rotation);
    close(flip(r.loadings, sg), e.rotation, c.tol, 'rotation', out);
    close(flip(r.scores, sg), e.scores, c.tol, 'scores', out);
  } else if (c.fn === 'euclidean') {
    close(euclidean(a.X), e.D, c.tol, 'D', out);
  } else if (c.fn === 'cmdscale') {
    const r = mv.cmdscale(a.D, { k: a.k });
    close(flip(r.points, signs(r.points, e.points)), e.points, c.tol, 'points', out);
    close(r.eigenvalues, e.eig, c.tol, 'eig', out);
    close(r.gof, e.GOF, c.tol, 'GOF', out);
    const neg = r.eigenvalues.filter((l) => l < -1e-9 * r.eigenvalues[0]).length;
    if (neg !== e.negative) out.push(`negative eigenvalues: got ${neg}, want ${e.negative}`);
  } else if (c.fn === 'hclust') {
    const r = mv.hclust(a.D, a.method);
    close(r.merges.map((m) => m.height), e.height, c.tol, 'height', out);
    r.merges.forEach((m, t) => { const p = [m.a, m.b].sort((x, y) => x - y); if (p[0] !== e.merge[t][0] || p[1] !== e.merge[t][1]) out.push(`merge ${t}: got ${p}, want ${e.merge[t]}`); });
    close(cophenetic(r), e.cophenetic, c.tol, 'cophenetic', out);
    e.cut.forEach((want, i) => { const got = r.cut(i + 2); if (got.join() !== want.join()) out.push(`cut(${i + 2}): got ${got}, want ${want}`); });
  } else throw new Error('unknown fn ' + c.fn);
  assert.deepEqual(out.slice(0, 8), [], `${c.id}: ${out.length} differences`);
});
