'use strict';

import { deepFreeze, stringList } from './support.js';

export class StyleInvalidationPlanner {
  constructor(options = {}) {
    this.registry = options.registry;
    this.maxResults = Math.max(1, Number(options.maxResults || 100_000));
  }

  plan(input = {}) {
    const sheets = new Set(stringList(input.sheets));
    const nodes = new Set(stringList(input.nodes));
    const references = new Set(stringList(input.tokens || input.references));
    const owners = new Set(stringList(input.owners));
    const reasons = [];
    for (const owner of owners) {
      for (const ir of this.registry?.byOwner?.(owner) || []) sheets.add(ir.sheetId);
      reasons.push({ kind: 'owner', value: owner });
    }
    for (const reference of references) {
      for (const node of this.registry?.dependingOn?.(reference) || []) { nodes.add(node.id); if (node.sheetId) sheets.add(node.sheetId); }
      reasons.push({ kind: 'reference', value: reference });
    }
    for (const nodeId of [...nodes]) {
      const node = this.registry?.node?.(nodeId);
      if (node?.sheetId) sheets.add(node.sheetId);
      reasons.push({ kind: 'node', value: nodeId });
    }
    if (sheets.size + nodes.size > this.maxResults) throw Object.assign(new RangeError('Style invalidation result limit exceeded.'), { code: 'CSS_STYLE_INVALIDATION_LIMIT' });
    return deepFreeze({ sheets: [...sheets].sort(), nodes: [...nodes].sort(), references: [...references].sort(), owners: [...owners].sort(), reasons });
  }
}

export default StyleInvalidationPlanner;
