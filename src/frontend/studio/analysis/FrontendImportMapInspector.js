'use strict';

import path from 'node:path';
import { importFresh, inside, maskUrl, normalizePath } from '../support/index.js';

export class FrontendImportMapInspector {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.file = path.resolve(this.root, options.file || 'config/importmap.js');
    this.allowedExternalOrigins = new Set(options.allowedExternalOrigins || []);
  }

  async inspect(options = {}) {
    const module = await importFresh(this.file);
    const map = module.default?.imports ? module.default : { imports: module.imports || module.default || {}, scopes: module.scopes || {} };
    const imports = map.imports || {};
    const entries = [];
    const issues = [];
    for (const [specifier, target] of Object.entries(imports).sort(([a], [b]) => a.localeCompare(b))) {
      const record = classify(specifier, target, this.root);
      entries.push(record);
      if (specifier.endsWith('/') !== String(target).endsWith('/')) issues.push(issue('error', 'prefix-mismatch', specifier, 'Import-map prefix specifiers and targets must both end with /.'));
      if (record.external && this.allowedExternalOrigins.size && !this.allowedExternalOrigins.has(record.origin)) issues.push(issue('error', 'external-origin-denied', specifier, `External origin is not allowlisted: ${record.origin}`));
      if (/^(?:javascript|data):/i.test(String(target))) issues.push(issue('error', 'unsafe-target', specifier, 'Unsafe import-map target protocol.'));
    }
    for (const required of options.required || []) if (!(required in imports)) issues.push(issue('error', 'missing-required', required, 'Required import-map specifier is missing.'));
    return Object.freeze({
      ok: !issues.some((item) => item.level === 'error'),
      file: normalizePath(path.relative(this.root, this.file)),
      entries: Object.freeze(entries),
      scopes: map.scopes || {},
      issues: Object.freeze(issues),
    });
  }
}
function classify(specifier, target, root) {
  const value = String(target);
  let external = false; let origin = null; let file = null;
  try { const url = new URL(value, 'http://rawnode.local'); external = url.origin !== 'http://rawnode.local'; origin = external ? url.origin : null; }
  catch {}
  if (!external && value.startsWith('/')) file = path.resolve(root, 'public', value.replace(/^\/+/, ''));
  return Object.freeze({ specifier, target: maskUrl(value), external, origin, file: file ? normalizePath(path.relative(root, file)) : null });
}
function issue(level, code, specifier, message) { return Object.freeze({ level, code, specifier, message }); }
export default FrontendImportMapInspector;
