// Path check for the local test server in measure.mjs: a request may only read files inside root.
// A plain startsWith(root) would let a sibling such as /a/root-evil pass for root /a/root.
import path from 'node:path';
export const isInside = (root, p) => {
  const rel = path.relative(path.resolve(root), path.resolve(p));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
};
export const fileFor = (root, pathname) => {
  const file = path.join(path.resolve(root), path.normalize(pathname));
  if (!isInside(root, file)) throw new Error('outside');
  return file;
};
