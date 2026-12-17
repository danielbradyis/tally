// Not part of `npm test`: runs the generator and a Monte Carlo permutation test in Chromium
// (Playwright, already on the cloud machine) and in Node, and compares every number.
// Run: node test/browser-check.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // found through NODE_PATH on the cloud machine
import { createRng } from '../rng.mjs';
import { twoSample, pairedSignFlip } from '../permutation.mjs';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const work = (createRng, twoSample, pairedSignFlip) => {
  const r = createRng(20261118, 2), out = [];
  for (let i = 0; i < 2000; i++) out.push(r.nextU32(), r.uniform(), r.below(977));
  out.push(...r.shuffle(Array.from({ length: 100 }, (_, i) => i)));
  const x = Array.from({ length: 16 }, (_, i) => Math.sqrt(i + 1) * 1.3), y = Array.from({ length: 17 }, (_, i) => Math.sqrt(i + 2));
  const a = twoSample(x, y, { seed: 5, draws: 9999 }), b = pairedSignFlip(Array.from({ length: 30 }, (_, i) => Math.sqrt(i) - 2.5), { seed: 6, draws: 9999 });
  out.push(a.count, a.p, a.mcSe, b.count, b.p, b.mcSe);
  return out;
};
const node = work(createRng, twoSample, pairedSignFlip);
const browser = await chromium.launch();
const page = await browser.newPage();
const rngUrl = 'data:text/javascript;base64,' + Buffer.from(src('rng.mjs')).toString('base64');
const permUrl = 'data:text/javascript;base64,' + Buffer.from(src('permutation.mjs').replace("'./rng.mjs'", JSON.stringify(rngUrl))).toString('base64');
const inBrowser = await page.evaluate(async ([rngUrl, permUrl, fn]) => {
  const rng = await import(rngUrl), perm = await import(permUrl);
  return new Function('return (' + fn + ')')()(rng.createRng, perm.twoSample, perm.pairedSignFlip);
}, [rngUrl, permUrl, work.toString()]);
await browser.close();
const same = node.length === inBrowser.length && node.every((v, i) => Object.is(v, inBrowser[i]));
console.log(same ? `SAME: ${node.length} numbers identical in Node ${process.version} and Chromium` : 'DIFFERENT');
process.exit(same ? 0 : 1);
