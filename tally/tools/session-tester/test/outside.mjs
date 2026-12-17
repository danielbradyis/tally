// Every check of the outside-check files in one run (11 November 2026). Run from tally/ after building:
//   node tools/session-tester/test/outside.mjs [dir]
// Walks every pack (and the mice-done, mice-mixed and sports-mixed walks) to both files, written into dir (default ../out/files),
// then runs the unit tests (choice, dummy, analyse, power, prompts and the rest), with the walked files checked as well,
// then session.mjs and keyboard.mjs in a browser.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
const here = import.meta.dirname, dir = resolve(process.argv[2] || resolve(here, '..', 'out', 'files'));
const walks = [['cells'], ['education'], ['mice'], ['psychology'], ['silk-materials'], ['silkworms'], ['sports'], ['mice', 'mice-done'], ['mice', 'mice-mixed'], ['sports', 'sports-mixed', true], ['psychology', 'psychology-tied', true], ['psychology', 'psychology-weaker', true], ['mice', 'mice-m'], ['mice', 'mice-sexsd', true], ['education', 'education-places', true], ['mice', 'mice-places-done', true], ['mice', 'mice-several', true], ['silkworms', 'silkworms-amounts', true], ['mice', 'mice-conduct', true], ['psychology', 'psychology-conduct', true], ['mice', 'mice-litter', true], ['mice', 'mice-pool', true], ['mice', 'mice-whole', true], ['mice', 'mice-undecided', true], ['psychology', 'psychology-in-turn', true], ['sports', 'sports-teams-turn', true], ['psychology', 'psychology-rating-sex', true], ['mice', 'mice-surv-sex', true]
  // job K: nothing given on purpose (each types numbers)
  , ['mice', 'mice-strains', true], ['psychology', 'psychology-relate', true], ['psychology', 'psychology-agree', true], ['psychology', 'psychology-share', true], ['cells', 'cells-fixed', true], ['silkworms', 'silkworms-share', true], ['sports', 'sports-sex', true], ['cells', 'cells-log', true], ['silkworms', 'silkworms-speed', true], ['psychology', 'psychology-cross', true]
  // job L: strains or lines, the named second thing, two things with a start value
  , ['mice', 'mice-lines', true], ['mice', 'mice-second', true], ['psychology', 'psychology-second', true]];
// The seven pack walks type numbers, so file 2 carries the power by simulation; the two extra mice walks leave the
// boxes blank, so their files say the numbers are illustrative and make no power statement. sports-mixed (C32
// inside C38: both sexes in one team, the whole team gets it) types numbers, so it carries the power as well.
const NUMBERS = process.env.NUMBERS || '{"typical":25,"lowest":15,"highest":35,"smallest":6}';
// Job J: cells-log (logs and repeats at one go), silkworms-speed (one rate per larva) and psychology-cross (the
// crossover with the period) type numbers as well.
// mice-sexsd (job 2c) also says on the numbers screen that females may vary more.
// The two crossover walks of job N have each one set against itself, so the usual smallest difference (6) gives 100%
// power (a fault in the plan, no figure); they use 2, so their file 2 shows a power figure.
const numbersFor = plan => plan === 'mice-sexsd' ? JSON.stringify(Object.assign(JSON.parse(NUMBERS), { sexsd: 'female' })) : /in-turn|teams-turn/.test(plan || '') ? JSON.stringify(Object.assign(JSON.parse(NUMBERS), { smallest: 2 })) : NUMBERS;
let bad = 0;
for (const [pack, plan, typed] of walks) {
  try { const out = execFileSync('node', [resolve(here, 'walk.mjs'), pack, ...(plan ? [resolve(here, plan + '.json')] : [])], { env: { ...process.env, FILES: dir, FILESTAG: plan || pack, NUMBERS: plan && !typed ? '{}' : numbersFor(plan) }, encoding: 'utf8' }); console.log(out.split('\n').filter(l => !/screens:/.test(l)).join('\n').trim()); }
  catch (e) { bad++; console.log(String(e.stdout || e.message)); }
}
try { execFileSync('node', ['--test', ...['choice', 'dummy', 'analyse', 'power', 'prompts', 'tied', 'sexgender', 'sexsd', 'units', 'family', 'jobm', 'conduct', 'strata', 'blind', 'session-pack', 'observed', 'jobj', 'l'].map(t => resolve(here, t + '.test.mjs'))], { env: { ...process.env, FILESDIR: dir }, stdio: 'inherit' }); } catch (e) { bad++; }
// The browser checks of session files and of keyboard use (audit U, finding 5), so a failure there is seen every time.
for (const t of ['session', 'keyboard']) { try { execFileSync('node', [resolve(here, t + '.mjs')], { stdio: 'inherit' }); } catch (e) { bad++; } }
console.log(bad ? `${bad} part(s) failed` : 'outside check files: all passed');
process.exit(bad ? 1 : 0);
