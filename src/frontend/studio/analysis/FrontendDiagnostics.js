'use strict';

import { access } from 'node:fs/promises';
import path from 'node:path';
import { deepFreeze } from '../support/index.js';

const REQUIRED = Object.freeze([
  'resources/assets/js/reactive/index.js',
  'resources/assets/js/reactive/runtime/index.js',
  'resources/assets/js/reactive/router/enterprise.js',
  'resources/assets/js/reactive/ssr/index.js',
  'resources/assets/js/reactive/hydration/index.js',
  'config/importmap.js',
  'config/frontend.js',
]);

export class FrontendDiagnostics {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.manager = options.manager || null; }
  async doctor(options = {}) {
    const checks = [];
    for (const relative of REQUIRED) checks.push(await exists(this.root, relative));
    const manifest = await this.manager?.manifestManager?.verify({ required: options.requireManifest === true }).catch((error) => ({ ok: false, error: { code: error.code, message: error.message } }));
    if (manifest) checks.push(Object.freeze({ name: 'frontend manifest', ok: manifest.ok !== false, severity: options.requireManifest ? 'error' : 'warning', details: manifest }));
    const importmap = await this.manager?.importMapInspector?.inspect({ required: ['#reactive', '#mvc', '#frontend/', '#frontend-studio'] }).catch((error) => ({ ok: false, issues: [{ level: 'error', message: error.message }] }));
    if (importmap) checks.push(Object.freeze({ name: 'frontend import map', ok: importmap.ok, severity: 'error', details: importmap }));
    const errors = checks.filter((item) => !item.ok && item.severity === 'error');
    const warnings = checks.filter((item) => !item.ok && item.severity !== 'error');
    return deepFreeze({ ok: errors.length === 0, root: this.root, checks, errors, warnings });
  }
  health() { return deepFreeze({ ok: true, root: this.root, manifest: this.manager?.manifestManager?.snapshot?.() || null, definitions: this.manager?.registry?.snapshot?.() || null, cache: this.manager?.snapshot?.() || null }); }
}
async function exists(root, relative) { try { await access(path.join(root, relative)); return Object.freeze({ name: relative, ok: true, severity: 'error' }); } catch { return Object.freeze({ name: relative, ok: false, severity: 'error' }); } }
export default FrontendDiagnostics;
