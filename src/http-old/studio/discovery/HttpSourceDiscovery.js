'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveInside, rootOf, sha256, walkFiles } from '../support/index.js';

export class HttpSourceDiscovery {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.directories = (options.directories || [
      'app/Http',
      'routes/http',
      'resources/assets/js/http',
      'resources/http-studio',
    ]).map((entry) => resolveInside(this.root, entry, 'HTTP source directory'));
    this.maxFiles = Math.max(1, Number(options.maxFiles) || 100_000);
    this.maxSourceBytes = Math.max(1, Number(options.maxSourceBytes) || 8 * 1024 * 1024);
  }

  async discover() {
    const sources = [];
    const issues = [];
    for (const directory of this.directories) {
      const files = await walkFiles(directory, { extensions: new Set(['.js', '.mjs', '.json', '.rnv', '.md']), maxFiles: this.maxFiles });
      for (const file of files) {
        const stat = await fs.stat(file);
        const relative = path.relative(this.root, file).split(path.sep).join('/');
        if (stat.size > this.maxSourceBytes) {
          issues.push({ code: 'HTTP_SOURCE_TOO_LARGE', severity: 'error', file: relative, message: `HTTP source exceeds ${this.maxSourceBytes} bytes.` });
          continue;
        }
        const bytes = await fs.readFile(file);
        sources.push({ path: relative, kind: classify(relative), bytes: stat.size, checksum: sha256(bytes) });
      }
    }
    return Object.freeze({ sources: Object.freeze(sources.sort((a, b) => a.path.localeCompare(b.path))), issues: Object.freeze(issues) });
  }
}

function classify(file) {
  if (file.startsWith('routes/http/')) return 'server-route';
  if (file.startsWith('resources/assets/js/http/')) return 'browser-client';
  if (file.includes('/stories/')) return 'story';
  if (file.includes('/scenarios/')) return 'scenario';
  if (file.includes('/Middleware/')) return 'middleware';
  if (file.includes('/Policies/')) return 'policy';
  if (file.includes('/Controllers/')) return 'controller';
  if (file.includes('/Requests/')) return 'request';
  if (file.includes('/Resources/')) return 'resource';
  return 'definition';
}

export default HttpSourceDiscovery;
