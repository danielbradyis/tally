// wording-fixture.mjs: saves the Result page text of every smoke-walk case (tools/walk33/walk-tests.mjs) for the Wording Check test
// (tests/wording-check.test.mjs). Run after a walk:  node tools/walk33/wording-fixture.mjs <walk-out folder>
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2] || 'walk-out');
const rows = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
const pages = rows.map(r => ({ id: r.id, text: String((r.pageText || {}).result || '') })).filter(p => p.text.trim());
fs.writeFileSync(path.join(here, '..', '..', 'tests', 'wording-check-pages.json'), JSON.stringify(pages, null, 1) + '\n');
console.log(pages.length + ' Result pages saved to tests/wording-check-pages.json');
