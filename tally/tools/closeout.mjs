// Close-out check (Daniel, 30 Nov 2026): free, no AI. Run from the repository root, after
//   git fetch origin '+refs/heads/*:refs/remotes/origin/*'
//   node tally/tools/closeout.mjs [--since YYYY-MM-DD] [--json] [--all] [--acknowledge-before YYYY-MM-DD]
// Five lists: 1 open jobs (newest first), 2 work not on main, 3 hashes that do not exist, 4 unchecked claims,
// 5 API result folders (verify-out-*) on a remote branch, not on main, not closed by a merged, dropped or closed line.
// Exit 0 = nothing open, 1 = something open, 2 = the repository cannot be checked (shallow clone, no JOB-LOG, a git
// error, a bad option).
// Jobs named in tally/docs/jobs/closeout/ACKNOWLEDGED.md (`job name | acknowledged YYYY-MM-DD by who: reason`) are
// not listed but counted in one line. `--acknowledge-before DATE` APPENDS a line to that file for every open job
// started before DATE (it never rewrites the file) and exits 0.
// Reuses openJobsWhere and jobKey (tools/hooks/stop-rules.mjs, the stop hook's JOB-LOG parser) and parseListed,
// isKnown and KNOWN_MISSING (weekly-check.mjs). lost-work.mjs and logged-commits.mjs run on import, so their rules
// (a file counts as "not on main" when main's history never held the branch's exact version; hashes of 17 characters
// are helper ids; a hash needs a letter and a digit) are repeated here in a few lines, not changed there.
import { execFileSync } from 'node:child_process';
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openJobsWhere, jobKey } from '../../tools/hooks/stop-rules.mjs';
import { parseListed, isKnown, KNOWN_MISSING } from './weekly-check.mjs';

const JOB_LOG = 'tally/docs/JOB-LOG.md';
const SCOPE = 'tally/docs/TALLY-STATS-SCOPE-2026-11-22.md';
const ACK = 'tally/docs/jobs/closeout/ACKNOWLEDGED.md';
const CLAIM_FROM = '2026-11-29';
const CLAIM_EVENTS = ['reviewed', 'checked', 'merged'];   // by start: "checked by manager" and "merged-with-records" count
const HASH = /(?<![0-9a-zA-Z_\/.-])([0-9a-f]{7,40})(?![0-9a-zA-Z_])/g;
const isHash = h => /[a-f]/.test(h) && /[0-9]/.test(h) && h.length !== 17;   // 17 characters = a helper id

const realDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export function parseArgs(argv) {
  const o = { since: '2026-11-22', json: false, all: false, today: null, ackBefore: null };
  const date = (flag, i) => { const v = argv[i]; if (!realDate(v)) throw new Error(`${flag} needs a date like 2026-11-22 (got ${v === undefined ? 'nothing' : '"' + v + '"'}).`); return v; };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--since') o.since = date('--since', ++i);
    else if (argv[i] === '--today') o.today = date('--today', ++i);
    else if (argv[i] === '--acknowledge-before') o.ackBefore = date('--acknowledge-before', ++i);
    else if (argv[i] === '--json') o.json = true;
    else if (argv[i] === '--all') o.all = true;
    else throw new Error(`Unknown option "${argv[i]}". Options: --since DATE, --json, --all, --acknowledge-before DATE.`);
  }
  return o;
}

const nm = s => s.length > 60 ? s.slice(0, 57) + '...' : s;
/* a log line may start with "| " (a table row): the date and the cells are read the same way */
const cells = line => line.replace(/^\|\s*/, '').split('|').map(s => s.trim());
const dateOf = line => (line.match(/^\|?\s*(\d{4}-\d{2}-\d{2}) \|/) || [])[1] || null;
const days = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));

/* 1. started with no later merged or dropped line; WIP, checked and handover sent do not close it. Newest first. */
export function openJobs(logText, since, today) {
  const lines = logText.split(/\r?\n/);
  const open = openJobsWhere(logText, line => (dateOf(line) || '') >= since, ['merged', 'dropped']);
  return open.map(({ job, line }) => {
    const started = dateOf(lines[line - 1]);
    let wip = null;
    for (let i = line; i < lines.length; i++) {
      const f = lines[i].split('|').map(s => s.trim());
      if (f.length >= 3 && f[1].toLowerCase().startsWith('wip') && jobKey(f[2]) === jobKey(job)) wip = { date: dateOf(lines[i]), reason: f.slice(3).join(' | '), line: i + 1 };
    }
    return { job, line, started, wip, age: days(wip && wip.date || started, today) };
  }).sort((a, b) => b.started.localeCompare(a.started) || b.line - a.line);
}

/* ACKNOWLEDGED.md: `job name | acknowledged YYYY-MM-DD by who: reason`; any other line is ignored */
export function parseAcknowledged(text) {
  const out = [];
  for (const l of String(text || '').split(/\r?\n/)) {
    const m = l.match(/^(.+?) \| acknowledged (\d{4}-\d{2}-\d{2}) by /);
    if (m) out.push({ key: jobKey(m[1]), date: m[2] });
  }
  return out;
}
/* splits open jobs into those still to answer for and those acknowledged on or after the day they started */
export function splitAcknowledged(jobs, ackText) {
  const acks = parseAcknowledged(ackText);
  const shown = [], hidden = [];
  for (const j of jobs) (acks.some(a => a.key === jobKey(j.job) && a.date >= j.started) ? hidden : shown).push(j);
  return { shown, hidden };
}
export function acknowledgeLines(jobs, before, today, who = 'closeout.mjs') {
  return jobs.filter(j => j.started < before).map(j => `${j.job} | acknowledged ${today} by ${who}: historic, never given a merged or dropped line, not verified closed`);
}

/* the branches the scope page lists with a next step */
export function listedWithNextStep(scopeText) {
  const names = new Set(parseListed(scopeText));
  const out = new Set();
  for (const l of String(scopeText).split('\n')) {
    const c = l.split('|').map(s => s.trim().replace(/^`|`$/g, ''));
    if (c.length >= 4 && names.has(c[1]) && c[3]) out.add(c[1]);
  }
  return out;
}

/* 6: a row of "Unmerged branches" that names a tip hash must match the branch on GitHub. Cause it fixes: the end
   report of 1 Dec gave comment-box's tip as 1d5c77aa4 while GitHub held f6015f144 (saved 8 minutes before it). */
export function staleTips(scopeText, tipOf) {
  const out = [];
  for (const l of String(scopeText).split('\n')) {
    const c = l.split('|').map(s => s.trim().replace(/^`|`$/g, ''));
    if (c.length < 4 || !/^claude\//.test(c[1])) continue;
    const m = /^([0-9a-f]{7,40})\b/.exec(c[2]); if (!m) continue;
    const tip = tipOf(c[1]);
    if (tip && !tip.startsWith(m[1])) out.push({ branch: c[1], row: m[1], tip: tip.slice(0, 9) });
  }
  return out;
}

/* 3: every hash named on a log line dated from `since` must be on the remote */
export function hashProblems(logText, since, existsFn) {
  const missing = [], seen = new Map();
  logText.split(/\r?\n/).forEach((text, i) => {
    const d = dateOf(text); if (!d || d < since) return;
    for (const m of text.matchAll(HASH)) {
      const h = m[1]; if (!isHash(h) || isKnown(h, KNOWN_MISSING)) continue;
      if (!seen.has(h)) seen.set(h, existsFn(h));
      if (!seen.get(h)) missing.push({ line: i + 1, hash: h, text: text.slice(0, 120) });
    }
  });
  return missing;
}

/* 4: a reviewed, checked, checked by manager or merged line from max(since, 2026-11-29) with no hash at all */
export function uncheckedClaims(logText, since = CLAIM_FROM) {
  const from = since > CLAIM_FROM ? since : CLAIM_FROM;
  const out = [];
  logText.split(/\r?\n/).forEach((text, i) => {
    const d = dateOf(text); if (!d || d < from) return;
    const f = cells(text); if (f.length < 3) return;
    const kind = f[1].toLowerCase();
    if (!CLAIM_EVENTS.some(e => kind.startsWith(e))) return;
    if ([...text.matchAll(HASH)].some(m => isHash(m[1]))) return;
    out.push({ line: i + 1, date: d, event: f[1], job: f[2], text: text.slice(0, 120) });
  });
  return out;
}

/* 5: result folders tally/docs/jobs/<x>/verify-out-<job>/ on a remote branch, not on main, not closed */
const RESULT_DIR = /^tally\/docs\/jobs\/[^/]+\/verify-out-([^/]+)$/;
export function resultFolders(lsTreeLines) {
  return lsTreeLines.map(l => l.trim()).filter(l => RESULT_DIR.test(l)).map(l => ({ folder: l, job: l.match(RESULT_DIR)[1] }));
}
/* the job name as a whole word: results-words-1 or words-10 do not name words-1; verify-out-words-1 does */
const names = (field, job) => new RegExp('(?<![A-Za-z0-9-])(?:verify-out-)?' + job.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z0-9-])').test(field);
/* closed: a merged or dropped line whose job field contains the job name, or a closed line naming verify-out-<job> */
export function isClosed(job, logText) {
  return logText.split(/\r?\n/).some(text => {
    const f = cells(text); if (f.length < 3) return false;
    const kind = f[1].toLowerCase();
    if (kind === 'merged' || kind === 'dropped') return names(f[2], job);
    return kind === 'closed' && f[2].includes('verify-out-' + job) && names(f[2], job);
  });
}
/* the newest JOB-LOG line naming the job (latest date, later line on a tie), first 150 characters, or null */
export function newestLogLine(job, logText) {
  let best = null;
  for (const text of logText.split(/\r?\n/)) {
    if (!names(text, job)) continue;
    const d = dateOf(text) || '';
    if (!best || d >= best.d) best = { d, text };
  }
  return best ? best.text.slice(0, 150) : null;
}
/* entries: [{branch, folder, date}] for folders not on main; returns the open ones with their log line */
export function openApiResults(entries, logText) {
  return entries.map(e => ({ ...e, job: e.folder.match(RESULT_DIR)[1] }))
    .filter(e => !isClosed(e.job, logText))
    .map(e => ({ ...e, logLine: newestLogLine(e.job, logText) || 'never logged' }));
}

const fail = msg => { console.log(msg); process.exit(2); };

function run() {
  const opt = parseArgs(process.argv.slice(2));
  const today = opt.today || new Date().toISOString().slice(0, 10);
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const gitZ = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] }).split('\0');
  if (git('rev-parse', '--is-shallow-repository') === 'true') fail('This is a shallow clone: run `git fetch --unshallow origin` first, then run this again.');
  let log;
  try { log = readFileSync(JOB_LOG, 'utf8'); } catch { fail(`Cannot read ${JOB_LOG}: run this from the repository root.`); }
  let scope = ''; try { scope = readFileSync(SCOPE, 'utf8'); } catch {}
  let ack = ''; try { ack = readFileSync(ACK, 'utf8'); } catch {}
  try { git('rev-parse', '--verify', '--quiet', 'origin/main'); } catch { fail("No origin/main: run git fetch origin '+refs/heads/*:refs/remotes/origin/*' first."); }

  /* 1 */
  const allOpen = openJobs(log, opt.since, today);
  if (opt.ackBefore) {
    const { shown } = splitAcknowledged(allOpen, ack);
    const lines = acknowledgeLines(shown, opt.ackBefore, today);
    if (lines.length) {
      if (!existsSync(ACK)) appendFileSync(ACK, '# Acknowledged historic jobs\n\nOne line per job: `job name | acknowledged YYYY-MM-DD by who: reason`. Appended by `node tally/tools/closeout.mjs --acknowledge-before DATE`; never rewritten.\n\n');
      appendFileSync(ACK, lines.join('\n') + '\n');
    }
    console.log(`Appended ${lines.length} line${lines.length === 1 ? '' : 's'} to ${ACK} (open jobs started before ${opt.ackBefore}).`);
    process.exit(0);
  }
  const { shown: jobs, hidden } = splitAcknowledged(allOpen, ack);
  /* 2 */
  const listed = listedWithNextStep(scope);
  const mainBlobs = new Set();
  const hist = gitZ('log', '--format=', '--raw', '-z', '--no-renames', '--no-abbrev', 'origin/main', '--', 'tally/');
  for (let i = 0; i < hist.length; i++) {
    const m = hist[i].match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+$/); if (m) mainBlobs.add(m[1]);
  }
  const heads = git('branch', '-r', '--no-merged', 'origin/main', '--list', 'origin/claude/*').split('\n').map(s => s.trim()).filter(b => b && !b.includes('->'));
  const own = git('rev-parse', '--abbrev-ref', 'HEAD');
  const refs = heads.map(b => ({ name: b.replace(/^origin\//, ''), ref: b }));
  if (own && own !== 'HEAD' && !refs.some(r => r.name === own) && git('rev-list', '--count', 'origin/main..' + own) !== '0') refs.push({ name: own, ref: own, local: true });
  const onMain = path => { try { git('cat-file', '-e', 'origin/main:' + path); return true; } catch { return false; } };
  const work = [];
  for (const { name, ref, local } of refs) {
    if (listed.has(name)) continue;
    let base; try { base = git('merge-base', 'origin/main', ref); } catch { base = null; }
    const rows = [];
    if (base) { const t = gitZ('diff', '--name-status', '-z', '--no-renames', base, ref, '--', 'tally/'); for (let i = 0; i + 1 < t.length; i += 2) rows.push([t[i], t[i + 1]]); }
    const files = [];
    for (const [st, f] of rows) {
      if (st === 'D') { if (onMain(f)) files.push(f + ' (deleted)'); continue; }   // main also deleted it: nothing to save
      let blob; try { blob = git('rev-parse', ref + ':' + f); } catch { files.push(f + ' (unreadable)'); continue; }
      if (!mainBlobs.has(blob)) files.push(f);
    }
    if (!files.length) continue;
    work.push({ branch: name, local: !!local, date: git('log', '-1', '--format=%cs', ref), count: files.length, first: files.slice(0, 3) });
  }
  work.sort((a, b) => b.date.localeCompare(a.date));
  /* 3 */
  const remote = git('rev-list', '--remotes').split('\n').filter(Boolean).sort();
  const onRemote = h => { let lo = 0, hi = remote.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (remote[mid] < h) lo = mid + 1; else hi = mid; } return lo < remote.length && remote[lo].startsWith(h); };
  const missing = hashProblems(log, opt.since, onRemote);
  /* 4 */
  const claims = uncheckedClaims(log, opt.since);

  const lists = {
    openJobs: jobs.map(j => j.wip
      ? `Job "${nm(j.job)}" (line ${j.line}) started ${j.started} has no merged or dropped line; last WIP ${j.wip.date}, ${j.age} days ago: ${j.wip.reason}`
      : `Job "${nm(j.job)}" (line ${j.line}) started ${j.started}, ${j.age} days ago, has no merged, dropped or WIP line.`),
    notOnMain: work.map(w => `Branch ${w.branch}${w.local ? ' (local only, not pushed)' : ''} last commit ${w.date} has ${w.count} file${w.count === 1 ? '' : 's'} under tally/ not on main: ${w.first.join(', ')}${w.count > 3 ? ', ...' : ''}`),
    missingHashes: missing.map(m => `JOB-LOG line ${m.line} names ${m.hash}, which is not on the remote: ${m.text}`),
    uncheckedClaims: claims.map(c => `JOB-LOG line ${c.line} (${c.date}) "${c.event}" for "${nm(c.job)}" gives no commit hash: ${c.text}`),
  };
  /* 5: one ls-tree per branch */
  const treeDirs = ref => { try { return resultFolders(git('ls-tree', '-r', '-d', '--name-only', ref, 'tally/docs/jobs/').split('\n')); } catch { return []; } };
  const mainDirs = new Set(treeDirs('origin/main').map(x => x.folder));
  const apiEntries = [];
  for (const b of git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/').split('\n').map(x => x.trim())) {
    if (!b || b === 'origin' || b === 'origin/HEAD' || b === 'origin/main') continue;
    for (const { folder } of treeDirs(b)) if (!mainDirs.has(folder)) apiEntries.push({ branch: b.replace(/^origin\//, ''), ref: b, folder });
  }
  const apiOpen = openApiResults(apiEntries, log).map(e => ({ ...e, date: git('log', '-1', '--format=%cs', e.ref, '--', e.folder) }));
  lists.apiResults = apiOpen.map(e => `Branch ${e.branch} folder ${e.folder} last commit ${e.date}: ${e.logLine}`);
  /* 6 */
  const tipOf = b => { try { return git('rev-parse', 'origin/' + b); } catch { return null; } };
  lists.staleTips = staleTips(scope, tipOf).map(t => `Unmerged branches row for ${t.branch} names ${t.row}; GitHub tip is ${t.tip}: update the row`);
  const total = Object.values(lists).reduce((n, l) => n + l.length, 0);
  if (opt.json) { console.log(JSON.stringify({ since: opt.since, today, ...lists, acknowledgedHistoricJobs: hidden.length, open: total > 0 }, null, 1)); process.exit(total ? 1 : 0); }
  const titles = { openJobs: '1. OPEN JOBS', notOnMain: '2. WORK NOT ON MAIN', missingHashes: '3. HASHES THAT DO NOT EXIST', uncheckedClaims: '4. UNCHECKED CLAIMS', apiResults: '5. API RESULTS NOT ON MAIN', staleTips: '6. BRANCH TIPS NOT AS RECORDED' };
  const cut = s => s.length > 230 ? s.slice(0, 227) + '...' : s;
  for (const [k, items] of Object.entries(lists)) {
    console.log(`${titles[k]} (${items.length})`);
    const shown = opt.all ? items : items.slice(0, 15);
    for (const s of shown) console.log('  ' + (k === 'apiResults' ? s : cut(s)));
    if (shown.length < items.length) console.log(`  and ${items.length - shown.length} more (use --all)`);
    if (k === 'openJobs' && hidden.length) console.log(`  ${hidden.length} acknowledged historic job${hidden.length === 1 ? '' : 's'} not shown, file ${ACK}`);
  }
  console.log(`Open jobs ${lists.openJobs.length}; work not on main ${lists.notOnMain.length}; missing hashes ${lists.missingHashes.length}; unchecked claims ${lists.uncheckedClaims.length}; API results not on main ${lists.apiResults.length}; stale tips ${lists.staleTips.length}; since ${opt.since}; exit ${total ? 1 : 0}.`);
  process.exit(total ? 1 : 0);
}

function main() {
  try { run(); } catch (e) {
    if (e && e.code === 'ERR_PROCESS_EXIT') throw e;
    const first = String((e && (e.stderr || e.message)) || e).trim().split('\n')[0];
    fail(`closeout.mjs could not finish: ${first}`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
