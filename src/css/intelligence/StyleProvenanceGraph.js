'use strict';

import { deepFreeze } from './support.js';

export class StyleProvenanceGraph {
  constructor(options = {}) {
    this.registry = options.registry;
    this.maxDepth = Math.max(1, Number(options.maxDepth || 128));
  }

  trace(nodeId, options = {}) {
    const node = this.registry?.node?.(nodeId);
    if (!node) return null;
    const ir = this.registry.get(node.sheetId);
    const path = [];
    let current = node;
    let depth = 0;
    while (current && depth++ < (options.maxDepth || this.maxDepth)) {
      path.unshift(current);
      current = current.parentId ? ir?.get(current.parentId) : null;
    }
    const references = [];
    for (const dependency of node.dependencies || []) {
      references.push({ reference: dependency, dependents: this.registry.dependingOn(dependency).map((entry) => entry.id) });
    }
    return deepFreeze({ node, owner: ir?.owner || null, revision: ir?.revision || null, path, references });
  }

  traceSelector(sheetId, selector, property = null) {
    const ir = this.registry?.get?.(sheetId);
    if (!ir) return null;
    const matches = [...ir.nodes.values()].filter((node) => node.selector === selector && (!property || node.property === property));
    return deepFreeze({ sheetId: ir.sheetId, owner: ir.owner, selector, property, matches: matches.map((node) => this.trace(node.id)) });
  }

  snapshot() {
    const sheets = [];
    for (const ir of this.registry?.all?.() || []) sheets.push({ sheetId: ir.sheetId, owner: ir.owner, revision: ir.revision, nodes: ir.nodes.size });
    return deepFreeze({ sheets, revision: this.registry?.revision?.() || null });
  }
}

export default StyleProvenanceGraph;
