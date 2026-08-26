'use strict';

export class CssDependencyGraph {
  constructor(options = {}) {
    this.maxNodes = Math.max(1, Number(options.maxNodes || 100_000));
    this.maxEdges = Math.max(1, Number(options.maxEdges || 500_000));
    this.nodes = new Map();
    this.edges = new Map();
    this.reverse = new Map();
    this.metrics = options.metrics || null;
  }

  register(id, type = 'sheet', metadata = {}) {
    const key = String(id || '').trim(); if (!key) throw new TypeError('CSS graph node id is required.');
    if (!this.nodes.has(key) && this.nodes.size >= this.maxNodes) throw Object.assign(new RangeError('CSS dependency graph node limit exceeded.'), { code: 'CSS_GRAPH_NODE_LIMIT' });
    const current = this.nodes.get(key);
    this.nodes.set(key, Object.freeze({ id: key, type: String(type || current?.type || 'sheet'), metadata: Object.freeze({ ...(current?.metadata || {}), ...(metadata || {}) }) }));
    this.metrics?.gauge?.('graph_nodes', this.nodes.size);
    return this.nodes.get(key);
  }

  link(from, to, metadata = {}) {
    const source = String(from || '').trim(), target = String(to || '').trim();
    if (!source || !target) throw new TypeError('CSS dependency edge requires source and target.');
    if (!this.nodes.has(source)) this.register(source, 'unknown');
    if (!this.nodes.has(target)) this.register(target, 'unknown');
    const list = this.edges.get(source) || new Map();
    if (!list.has(target) && this.edgeCount() >= this.maxEdges) throw Object.assign(new RangeError('CSS dependency graph edge limit exceeded.'), { code: 'CSS_GRAPH_EDGE_LIMIT' });
    list.set(target, Object.freeze({ from: source, to: target, metadata: Object.freeze({ ...(metadata || {}) }) })); this.edges.set(source, list);
    const reverse = this.reverse.get(target) || new Set(); reverse.add(source); this.reverse.set(target, reverse);
    this.metrics?.gauge?.('graph_edges', this.edgeCount()); return this;
  }

  unlink(from, to) { const source = String(from), target = String(to); const list = this.edges.get(source); const removed = list?.delete(target) || false; if (list?.size === 0) this.edges.delete(source); const reverse = this.reverse.get(target); reverse?.delete(source); if (reverse?.size === 0) this.reverse.delete(target); return removed; }
  get(id) { return this.nodes.get(String(id)) || null; }
  dependencies(id, options = {}) { return this._walk(String(id), this.edges, options); }
  dependents(id, options = {}) { const map = new Map([...this.reverse].map(([key, set]) => [key, new Map([...set].map((value) => [value, { from:key,to:value }]))])); return this._walk(String(id), map, options); }

  _walk(id, map, options = {}) {
    const transitive = options.transitive !== false; const includeRoot = options.includeRoot === true; const maxDepth = Math.max(0, Number(options.maxDepth ?? 128));
    const output = []; const seen = new Set(); const queue = [{ id, depth: 0 }];
    while (queue.length) {
      const current = queue.shift(); if (seen.has(current.id)) continue; seen.add(current.id);
      if ((includeRoot || current.id !== id) && this.nodes.has(current.id)) output.push(this.nodes.get(current.id));
      if (!transitive && current.depth >= 1 || current.depth >= maxDepth) continue;
      for (const child of map.get(current.id)?.keys?.() || []) queue.push({ id: child, depth: current.depth + 1 });
    }
    return Object.freeze(output);
  }

  closure(roots = [], options = {}) { const ids = new Set(); for (const root of roots) { ids.add(String(root)); for (const node of this.dependencies(root, { ...options, includeRoot: false })) ids.add(node.id); } return Object.freeze([...ids].map((id) => this.nodes.get(id)).filter(Boolean)); }
  edgeCount() { let count = 0; for (const list of this.edges.values()) count += list.size; return count; }
  snapshot() { return Object.freeze({ nodes: Object.freeze([...this.nodes.values()].map((node) => ({ ...node, metadata:{...node.metadata} }))), edges: Object.freeze([...this.edges.values()].flatMap((list) => [...list.values()].map((edge) => ({ ...edge, metadata:{...edge.metadata} })))), counts: Object.freeze({ nodes: this.nodes.size, edges: this.edgeCount() }) }); }
  clear() { this.nodes.clear(); this.edges.clear(); this.reverse.clear(); }
}

export default CssDependencyGraph;
