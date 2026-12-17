// Shared loader: the stored reference case G9.didStaggered.1 and the engine pieces.
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createGlm } from '../../glm/glm.mjs';
import { createDid } from '../did.mjs';
const here = (p) => new URL(p, import.meta.url);
export const dist = await loadDist();
export const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
export const lm = createLm({ la, dist });
export const glm = createGlm({ la, dist });
export const did = createDid({ dist, lm, glm });
const all = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-glmm-surv-svy-causal.json'), 'utf8'));
const find = (o) => { if (Array.isArray(o)) { for (const v of o) { const r = find(v); if (r) return r; } } else if (o && typeof o === 'object') { if (o.id === 'G9.didStaggered.1') return o; for (const v of Object.values(o)) { const r = find(v); if (r) return r; } } };
export const refCase = find(all);
export const refData = refCase.args[0];
export const close = (got, want, rel, abs = 1e-12) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
