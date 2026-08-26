'use strict';

import path from 'node:path';
import { opendir, realpath, stat } from 'node:fs/promises';
import { GlobMatcher } from './GlobMatcher.mjs';
import { relativePosix } from '../internal/paths.mjs';

export class FileDiscovery {
  constructor(configuration) {
    this.config = configuration;
    this.include = new GlobMatcher(configuration.include);
    this.exclude = new GlobMatcher(configuration.exclude);
  }

  async discover({ signal } = {}) {
    const files = new Set();
    const diagnostics = [];
    for (const rootValue of this.config.roots) {
      if (signal?.aborted) throw signal.reason;
      const root = path.resolve(this.config.rootDir, rootValue);
      try { await stat(root); } catch (error) {
        diagnostics.push({ type: 'discovery:missing-root', root, error: error.message });
        continue;
      }
      await this._walk(root, files, diagnostics, signal);
    }
    return { files: Array.from(files).sort(), diagnostics };
  }

  async _walk(root, files, diagnostics, signal) {
    const stack = [root];
    const visited = new Set();
    while (stack.length) {
      if (signal?.aborted) throw signal.reason;
      const directory = stack.pop();
      let canonical;
      try { canonical = await realpath(directory); } catch { canonical = directory; }
      if (visited.has(canonical)) continue;
      visited.add(canonical);
      let handle;
      try { handle = await opendir(directory); }
      catch (error) { diagnostics.push({ type: 'discovery:read-error', directory, error: error.message }); continue; }
      for await (const entry of handle) {
        if (signal?.aborted) throw signal.reason;
        const absolute = path.join(directory, entry.name);
        const relative = relativePosix(this.config.rootDir, absolute);
        if (this.exclude.matches(relative) || this.exclude.matches(`${relative}/`)) continue;
        if (entry.isDirectory()) stack.push(absolute);
        else if (entry.isFile() && this.include.matches(relative)) files.add(absolute);
      }
    }
  }
}
