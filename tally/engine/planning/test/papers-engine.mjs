// Prints the engine's answer for papers-cases.mjs: node papers-engine.mjs > papers-engine.out.json (run from engine/planning/test)
import { load } from '../../results/index.mjs';
import { CASES } from './papers-cases.mjs';
const A = await load(), out = {};
for (const [k, o] of Object.entries(CASES)) {
  const r = await A.planpaper(o);
  out[k] = r.ok ? { ok: true, sd: r.sd, p: r.p, rate: r.rate, hazard: r.hazard, share: r.share, sdUpper: r.browne && r.browne.upper, sdPlan: r.sdPlan, askUnitN: r.askUnitN, warnings: r.warnings, sdPooled: r.sdPooled, method: r.method }
    : { ok: false, why: r.why, route: r.route };
}
console.log(JSON.stringify(out, null, 1));
