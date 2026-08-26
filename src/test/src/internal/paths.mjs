'use strict';

import path from 'node:path';

export function normalizePath(value) {
  return path.resolve(String(value || '.'));
}

export function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

export function relativePosix(root, file) {
  return toPosix(path.relative(root, file));
}

export function ensureWithin(root, candidate) {
  const base = path.resolve(root);
  const target = path.resolve(candidate);
  const relative = path.relative(base, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    const error = new Error(`Path escapes configured root: ${target}`);
    error.code = 'RNT_PATH_ESCAPE';
    throw error;
  }
  return target;
}
