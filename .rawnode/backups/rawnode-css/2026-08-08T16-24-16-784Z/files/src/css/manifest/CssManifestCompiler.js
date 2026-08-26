'use strict';

import { createHash } from 'node:crypto';

export function stableStringify(value, spacing = 0) { return JSON.stringify(stable(value), null, spacing); }
export function sha256(value) { return createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value)).digest('hex'); }
function stable(value) { if (Array.isArray(value)) return value.map(stable); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])); }

export class CssManifestCompiler {
  constructor(options = {}) { this.manager = options.manager; this.version = options.version || '2.0.0'; this.maxBytes = Math.max(1024, Number(options.maxBytes || 32 * 1024 * 1024)); }
  compile(context = {}) {
    const css = this.manager;
    const sheets = css.sheets().map((entry) => ({ id:entry.id, hash:entry.hash, bytes:entry.bytes, scopeId:entry.scopeId||null, critical:entry.critical===true, owner:entry.owner||null, layer:entry.layer||null, media:entry.media||null, dependencies:[...(entry.dependencies||[])] })).sort((a,b)=>a.id.localeCompare(b.id));
    const payload = {
      schemaVersion: 2,
      cssVersion: this.version,
      environment: css.configuration.get('environment'),
      profile: css.configuration.get('profile'),
      scopeAttribute: css.configuration.get('scopeAttribute'),
      generatedAt: context.generatedAt || new Date().toISOString(),
      sheets,
      tokens: css.tokens.snapshot(),
      themes: css.themes.snapshot(),
      recipes: css.recipes?.snapshot?.() || null,
      atomic: css.atomic?.snapshot?.() || null,
      graph: css.graph?.snapshot?.() || null,
    };
    const identity = { ...payload }; delete identity.generatedAt;
    const buildId = sha256(identity);
    const manifest = Object.freeze({ ...payload, buildId });
    const bytes = Buffer.byteLength(stableStringify(manifest));
    if (bytes > this.maxBytes) throw Object.assign(new RangeError(`CSS manifest exceeds ${this.maxBytes} bytes.`), { code: 'CSS_MANIFEST_BYTES', details: { bytes, maxBytes:this.maxBytes } });
    return Object.freeze({ ...manifest, bytes });
  }
}
export default CssManifestCompiler;
