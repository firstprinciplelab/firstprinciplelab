'use strict';
import path from 'node:path';
import { digest, exists, importFresh, rootOf, deepFreeze } from '../support/index.js';
export class SdspaImportMapInspector {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root || process.cwd()); this.file = options.file || 'config/importmap.js'; }
  async inspect(options = {}) {
    let map = null; let source = 'none'; const issues = [];
    const service = options.service || (() => { try { return this.app?.resolve?.('view.importmap') || this.app?.resolve?.('importmap'); } catch { return null; } })();
    try {
      const snapshot = service?.snapshot?.({ includeMap: true });
      if (snapshot?.map || snapshot?.imports) { map = snapshot.map || snapshot; source = 'service'; }
    } catch (error) { issues.push({ level: 'warning', code: 'SDSPA_IMPORTMAP_SERVICE_FAILED', message: error.message }); }
    if (!map) {
      const file = path.resolve(this.root, this.file);
      if (await exists(file)) {
        try { const module = await importFresh(file, options.refresh === true); map = module.default || module.importmap || module; source = path.relative(this.root, file).replaceAll('\\', '/'); }
        catch (error) { issues.push({ level: 'error', code: 'SDSPA_IMPORTMAP_IMPORT_FAILED', message: error.message }); }
      }
    }
    const imports = map?.imports || map?.browser?.imports || map || {};
    const normalized = Object.fromEntries(Object.entries(imports || {}).filter(([, value]) => typeof value === 'string').sort(([a], [b]) => a.localeCompare(b)));
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), source, imports: normalized, buildId: map?.buildId || digest(normalized).slice(0, 24), hash: digest(normalized), issues });
  }
}
export default SdspaImportMapInspector;
