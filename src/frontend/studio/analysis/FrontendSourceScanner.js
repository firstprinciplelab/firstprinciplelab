'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { extractImports, fileSnapshot, normalizePath, walkFiles } from '../support/index.js';

const DEFAULT_ROOTS = Object.freeze([
  'resources/assets/js/app',
  'resources/assets/js/reactive/studio',
  'resources/assets/css',
  'resources/views/frontend',
  'resources/views/layouts/frontend',
  'resources/frontend/stories',
  'app/Frontend',
  'routes/frontend.js',
  'routes/http/frontend.js',
  'routes/ws/frontend.js',
]);

export class FrontendSourceScanner {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.roots = Object.freeze([...(options.roots || DEFAULT_ROOTS)]);
    this.maxFiles = Number(options.maxFiles) || 20_000;
  }

  async scan(options = {}) {
    const files = [];
    for (const relative of this.roots) {
      const absolute = path.resolve(this.root, relative);
      if (path.extname(absolute)) {
        try { files.push(absolute); } catch {}
        continue;
      }
      files.push(...await walkFiles(absolute, { maxFiles: this.maxFiles }));
    }
    const excluded = new Set(options.excluded || ['resources/assets/js/app/manifest.js']);
    const unique = [...new Set(files)].filter((absolute) => !excluded.has(normalizePath(path.relative(this.root, absolute)))).sort();
    const records = [];
    for (const absolute of unique) {
      let snapshot;
      try { snapshot = await fileSnapshot(this.root, absolute); }
      catch (error) { if (error?.code === 'ENOENT') continue; throw error; }
      const source = ['.js', '.mjs', '.cjs', '.rnv', '.md', '.css'].includes(snapshot.extension)
        ? await readFile(absolute, 'utf8')
        : '';
      records.push(Object.freeze({
        ...snapshot,
        kind: inferKind(snapshot.path),
        imports: snapshot.extension === '.js' || snapshot.extension === '.mjs' ? Object.freeze(extractImports(source)) : Object.freeze([]),
        metadata: Object.freeze(extractMetadata(snapshot.path, source)),
      }));
    }
    return Object.freeze(records);
  }
}

export function inferKind(file) {
  const value = normalizePath(file);
  if (/\/applications\//.test(value)) return 'application';
  if (/\/features\//.test(value)) return 'feature';
  if (/\/controllers\//.test(value)) return 'controller';
  if (/\/models\//.test(value)) return 'model';
  if (/\/stores?\//.test(value)) return 'store';
  if (/\/routes?\//.test(value) || /^routes\//.test(value)) return 'route';
  if (/\/pages\//.test(value)) return 'page';
  if (/\/layouts\//.test(value)) return 'layout';
  if (/\/components\//.test(value)) return 'component';
  if (/\/islands\//.test(value)) return 'island';
  if (/\/ui\//.test(value)) return 'ui';
  if (/\/stories\//.test(value)) return 'story';
  if (value.endsWith('.css')) return 'style';
  if (value.endsWith('.rnv')) return 'view';
  return 'source';
}

function extractMetadata(file, source) {
  const metadata = Object.create(null);
  metadata.exportsMount = /\bexport\s+(?:async\s+)?function\s+mount\b|\bexport\s+const\s+mount\b/.test(source);
  metadata.exportsUnmount = /\bexport\s+(?:async\s+)?function\s+unmount\b|\bexport\s+const\s+unmount\b/.test(source);
  metadata.componentKey = match(source, /\bstatic\s+key\s*=\s*['"]([^'"]+)['"]/);
  metadata.customElement = match(source, /customElements\.define\(\s*['"]([^'"]+)['"]/)
    || match(source, /\btagName\s*=\s*['"]([^'"]+)['"]/);
  metadata.pageName = match(source, /\bname\s*:\s*['"]([^'"]+)['"]/);
  metadata.pagePath = match(source, /\bpath\s*:\s*['"]([^'"]+)['"]/);
  metadata.routeNames = Object.freeze([...source.matchAll(/\bname\s*:\s*['"]([^'"]+)['"]/g)].map((item) => item[1]));
  metadata.routerOutlet = match(source, /\boutlet\s*:\s*['"]([^'"]+)['"]/);
  metadata.layoutTarget = match(source, /\bid\s*=\s*['"]([^'"]+)['"]/);
  metadata.islandSelectors = Object.freeze([...source.matchAll(/data-rn-island(?:-name)?\s*=\s*['"]([^'"]+)['"]/g)].map((item) => item[1]));
  metadata.hydrationStrategies = Object.freeze([...source.matchAll(/data-(?:rn-)?hydrate\s*=\s*['"]([^'"]+)['"]/g)].map((item) => item[1]));
  metadata.file = file;
  return metadata;
}
function match(source, pattern) { return source.match(pattern)?.[1] || null; }
export { DEFAULT_ROOTS as FRONTEND_SOURCE_ROOTS };
export default FrontendSourceScanner;
