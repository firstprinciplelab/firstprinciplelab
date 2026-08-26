'use strict';

import path from 'node:path';
import { lstat, realpath } from 'node:fs/promises';

export class GenerationPathError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'GenerationPathError';
    this.code = 'CONSOLE_GENERATION_PATH_INVALID';
    this.details = details;
  }
}

/** Restricts generation operations to one project root. */
export class PathPolicy {
  constructor(root = process.cwd(), options = {}) {
    this.root = path.resolve(String(root || process.cwd()));
    this.followSymlinks = options.followSymlinks === true;
    this.allowedRoots = Object.freeze([
      this.root,
      ...(options.allowedRoots || []).map((value) => path.resolve(String(value))),
    ]);
  }

  resolve(...segments) {
    for (const segment of segments.flat(Infinity)) {
      if (String(segment).includes('\0')) throw new GenerationPathError('Generation path contains a null byte.');
    }
    const candidate = path.resolve(this.root, ...segments.map(String));
    this.assert(candidate);
    return candidate;
  }

  assert(candidate) {
    const absolute = path.resolve(String(candidate || ''));
    if (!this.allowedRoots.some((root) => inside(root, absolute))) {
      throw new GenerationPathError(`Generation path escapes the configured root: ${absolute}`, {
        root: this.root,
        candidate: absolute,
      });
    }
    return absolute;
  }

  relative(candidate) { return path.relative(this.root, this.assert(candidate)).split(path.sep).join('/'); }

  async assertNoSymlinkEscape(candidate) {
    const absolute = this.assert(candidate);
    if (this.followSymlinks) return absolute;
    let cursor = path.dirname(absolute);
    while (inside(this.root, cursor)) {
      try {
        const info = await lstat(cursor);
        if (info.isSymbolicLink()) {
          const resolved = await realpath(cursor);
          if (!inside(this.root, resolved)) {
            throw new GenerationPathError(`Generation path traverses a symlink outside the project root: ${cursor}`, {
              root: this.root,
              symlink: cursor,
              resolved,
            });
          }
        }
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      if (cursor === this.root) break;
      const next = path.dirname(cursor);
      if (next === cursor) break;
      cursor = next;
    }
    return absolute;
  }
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export default PathPolicy;
