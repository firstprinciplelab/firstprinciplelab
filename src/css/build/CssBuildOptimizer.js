'use strict';
import { createHash } from 'node:crypto';

function sha256(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function byteLength(value) { return Buffer.byteLength(String(value)); }
function removeRanges(source, ranges) { let output = String(source); for (const range of [...ranges].sort((a, b) => b.start - a.start)) output = output.slice(0, range.start) + output.slice(range.end); return output; }

export class CssBuildOptimizer {
  constructor(options = {}) { this.manager = options.manager; this.maxBytes = Math.max(1024, Number(options.maxBytes || 64 * 1024 * 1024)); }

  optimizeSheet(entry, options = {}) {
    const source = String(entry.cssText || ''); let working = source; const removed = [];
    const index = this.manager.ruleIndex.parse(source, { sheetId: entry.id });
    if (options.pruneUnused === true && options.usage) {
      const report = this.manager.unused.analyze(index, options.usage);
      const byId = new Map(index.rules.map((rule) => [rule.id, rule]));
      const ranges = report.unused.map((item) => byId.get(item.ruleId)).filter(Boolean).map((rule) => ({ start: rule.start, end: rule.end, reason: 'unused', ruleId: rule.id }));
      working = removeRanges(working, ranges); removed.push(...ranges);
    }
    const dedupeIndex = this.manager.ruleIndex.parse(working, { sheetId: entry.id }); const seen = new Set(); const duplicates = [];
    for (const rule of dedupeIndex.rules) { const raw = working.slice(rule.start, rule.end).trim(); const key = JSON.stringify([rule.parents, raw]); if (seen.has(key)) duplicates.push({ start: rule.start, end: rule.end, reason: 'duplicate', ruleId: rule.id }); else seen.add(key); }
    working = removeRanges(working, duplicates); removed.push(...duplicates);
    const result = this.manager.compiler.compile(working, { id: `build-${entry.id}`, scoped: false, minify: options.minify !== false });
    return Object.freeze({ id: entry.id, cssText: result.cssText, hash: result.hash, originalBytes: byteLength(source), bytes: byteLength(result.cssText), removed: Object.freeze(removed), savedBytes: Math.max(0, byteLength(source) - byteLength(result.cssText)) });
  }

  build(options = {}) {
    const selected = options.roots?.length ? this.manager.criticalFor(options.roots, { transitive: options.transitive !== false }).sheets : this.manager.sheets();
    const unique = []; const hashes = new Set();
    for (const sheet of selected) { const identity = `${sheet.hash}:${sheet.media || ''}:${sheet.layer || ''}:${sheet.critical === true}`; if (hashes.has(identity)) continue; hashes.add(identity); unique.push(sheet); }
    const optimized = unique.map((sheet) => this.optimizeSheet(sheet, { minify: options.minify !== false, pruneUnused: options.pruneUnused === true, usage: options.usageBySheet?.[sheet.id] || options.usage || null }));
    const groups = new Map();
    for (let index = 0; index < unique.length; index++) { const sheet = unique[index], result = optimized[index]; const key = JSON.stringify([sheet.critical === true, sheet.media || null]); const group = groups.get(key) || { critical: sheet.critical === true, media: sheet.media || null, sheets: [], css: [] }; group.sheets.push(sheet.id); group.css.push(result.cssText); groups.set(key, group); }
    const bundles = [...groups.values()].map((group, index) => { const cssText = group.css.filter(Boolean).join('\n'); const hash = sha256(cssText); return Object.freeze({ id: `${group.critical ? 'critical' : 'application'}-${index + 1}-${hash.slice(0, 12)}`, critical: group.critical, media: group.media, sourceSheets: Object.freeze(group.sheets), cssText, hash, bytes: byteLength(cssText) }); });
    const originalBytes = unique.reduce((sum, sheet) => sum + byteLength(sheet.cssText), 0); const bytes = bundles.reduce((sum, bundle) => sum + bundle.bytes, 0); if (bytes > this.maxBytes) throw Object.assign(new RangeError(`Optimized CSS build exceeds ${this.maxBytes} bytes.`), { code: 'CSS_BUILD_BYTES', details: { bytes, maxBytes: this.maxBytes } });
    return Object.freeze({ version: 1, roots: Object.freeze([...(options.roots || [])]), sheets: unique.length, bundles: Object.freeze(bundles), originalBytes, bytes, savedBytes: Math.max(0, originalBytes - bytes), savedPercent: originalBytes ? Number((((originalBytes - bytes) / originalBytes) * 100).toFixed(2)) : 0, optimized: Object.freeze(optimized.map((entry) => ({ ...entry, cssText: undefined }))) });
  }
}
export default CssBuildOptimizer;
