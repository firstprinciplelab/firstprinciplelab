'use strict';

export class CriticalCssPlanner {
  constructor(options = {}) { this.graph = options.graph; this.collector = options.collector; this.manager = options.manager || null; }
  plan(roots = [], options = {}) {
    const rootIds = [...new Set((Array.isArray(roots) ? roots : [roots]).filter(Boolean).map(String))];
    const closure = this.graph?.closure?.(rootIds, { transitive: options.transitive !== false }) || [];
    const required = new Set([...rootIds, ...closure.map((node) => node.id)]);
    const sheets = [];
    for (const entry of this.collector?.list?.() || this.manager?.sheets?.() || []) {
      const nodeId = `sheet:${entry.id}`;
      const owner = entry.owner ? `owner:${entry.owner}` : null;
      if (entry.critical === true || required.has(nodeId) || required.has(entry.id) || (owner && required.has(owner))) sheets.push(entry);
    }
    const deduped = [...new Map(sheets.map((entry) => [entry.id, entry])).values()];
    return Object.freeze({ roots: Object.freeze(rootIds), nodes: Object.freeze([...required]), sheets: Object.freeze(deduped), cssText: deduped.map((entry) => entry.cssText).join('\n'), bytes: deduped.reduce((sum, entry) => sum + byteLength(entry.cssText), 0) });
  }
}
function byteLength(value) { return typeof Buffer !== 'undefined' ? Buffer.byteLength(String(value)) : new TextEncoder().encode(String(value)).byteLength; }
export default CriticalCssPlanner;
