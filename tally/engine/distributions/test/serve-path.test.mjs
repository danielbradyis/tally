// Tests of the server path check (serve-path.mjs). Run: node --test test/serve-path.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { isInside, fileFor } from './serve-path.mjs';
const root = path.resolve('/a/root');
test('a real child path is accepted', () => {
  assert.equal(isInside(root, path.join(root, 'test/page.html')), true);
  assert.equal(isInside(root, root), true);
  assert.equal(fileFor(root, '/test/page.html'), path.join(root, 'test', 'page.html'));
  assert.equal(isInside(root, path.join(root, '..file')), true);
});
test('a sibling sharing the prefix is refused', () => {
  assert.equal(isInside(root, path.resolve('/a/root-evil/x.html')), false);
  assert.equal(isInside(root, path.resolve('/a/root-evil')), false);
});
test('../ escapes are refused', () => {
  assert.equal(isInside(root, path.join(root, '../root-evil/x')), false);
  assert.equal(isInside(root, path.join(root, '..')), false);
  assert.throws(() => fileFor(root, '../root-evil/x.html'), /outside/);
  assert.throws(() => fileFor(root, '../../etc/passwd'), /outside/);
  assert.throws(() => fileFor(root, '..'), /outside/);
});
