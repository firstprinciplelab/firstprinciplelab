'use strict';

import { deepFreeze } from './support.js';

export class StyleQueryEngine {
  constructor(options = {}) {
    this.registry = options.registry;
    this.maxResults = Math.max(1, Number(options.maxResults || 10_000));
  }

  query(input = {}) {
    const kinds = new Set(asList(input.kind || input.kinds));
    const sheetIds = new Set(asList(input.sheetId || input.sheets));
    const owners = new Set(asList(input.owner || input.owners));
    const selector = input.selector == null ? null : String(input.selector);
    const property = input.property == null ? null : String(input.property);
    const token = input.token == null ? null : String(input.token);
    const text = input.text == null ? null : String(input.text).toLowerCase();
    const limit = Math.min(this.maxResults, Math.max(1, Number(input.limit || this.maxResults)));
    const output = [];
    for (const ir of this.registry?.all?.() || []) {
      if (sheetIds.size && !sheetIds.has(ir.sheetId)) continue;
      if (owners.size && !owners.has(ir.owner)) continue;
      for (const node of ir.nodes.values()) {
        if (kinds.size && !kinds.has(node.kind)) continue;
        if (selector && !String(node.selector || '').includes(selector)) continue;
        if (property && node.property !== property) continue;
        if (token && !(node.dependencies || []).includes(token) && node.value !== token) continue;
        if (text && !JSON.stringify(node).toLowerCase().includes(text)) continue;
        output.push(node);
        if (output.length >= limit) return deepFreeze({ results: output, truncated: true, limit });
      }
    }
    return deepFreeze({ results: output, truncated: false, limit });
  }

  explain(id) {
    const node = this.registry?.node?.(id);
    if (!node) return null;
    const ir = this.registry.get(node.sheetId);
    const ancestors = [];
    let current = node;
    while (current?.parentId) { current = ir?.get(current.parentId); if (current) ancestors.unshift(current); else break; }
    const dependents = [];
    if (node.kind === 'token-reference' || String(node.value || '').startsWith('--')) {
      for (const value of this.registry.dependingOn(node.value)) dependents.push(value);
    }
    return deepFreeze({ node, sheet: ir ? { sheetId: ir.sheetId, owner: ir.owner, revision: ir.revision } : null, ancestors, dependents });
  }
}

function asList(value) { return (Array.isArray(value) ? value : value == null ? [] : [value]).map(String); }
export default StyleQueryEngine;
