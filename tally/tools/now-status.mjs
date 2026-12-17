#!/usr/bin/env node
// Fast ground-truth status check for Tally managers (runs in under 1 second, no AI needed).
// Prints: origin/main tip, health of tally/docs/now/*.md against check-now.mjs, and newest unmerged remote claude/ branches.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checkNowLine, checkDecisions, isNowFile, isDecisionsFile } from '../../tools/hooks/check-now.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const mainTip = git('log', '-1', '--format=%h %cs %s', 'origin/main') || git('log', '-1', '--format=%h %cs %s', 'HEAD');
console.log(`origin/main: ${mainTip}`);
console.log('');

const mergedSet = new Set(
  git('branch', '-r', '--merged', 'origin/main')
    .split(/\r?\n/)
    .map((s) => s.trim().replace(/^origin\//, ''))
    .filter(Boolean)
);

const nowDir = path.join(root, 'tally', 'docs', 'now');
console.log('State files (tally/docs/now/):');
let anyFail = false;
for (const name of fs.readdirSync(nowDir).sort()) {
  const rel = `tally/docs/now/${name}`;
  if (!isNowFile(rel)) continue;
  const text = fs.readFileSync(path.join(nowDir, name), 'utf8');
  const lines = text.split(/\r?\n/).length;
  const probs = isDecisionsFile(rel) ? checkDecisions(text) : checkNowLine(text, (b) => mergedSet.has(b));
  const status = probs.length ? 'FAIL' : 'PASS';
  if (probs.length) anyFail = true;
  console.log(`  [${status}] ${name.padEnd(18)} ${String(lines).padStart(3)} lines, ${String(text.length).padStart(5)} chars`);
  for (const p of probs) console.log(`         -> ${p}`);
}

console.log('');
const unmergedLines = git(
  'for-each-ref',
  '--sort=-committerdate',
  '--no-merged=origin/main',
  '--format=%(refname:short)|%(objectname:short)|%(committerdate:short)',
  'refs/remotes/origin/claude/'
)
  .split(/\r?\n/)
  .filter(Boolean);

console.log(`Unmerged remote claude/ branches (newest 10 of ${unmergedLines.length}):`);
for (const row of unmergedLines.slice(0, 10)) {
  const [ref, hash, date] = row.split('|');
  console.log(`  - ${ref.replace(/^origin\//, '')} (${hash}, ${date})`);
}

if (anyFail) process.exit(1);
