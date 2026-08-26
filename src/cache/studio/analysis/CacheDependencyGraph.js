'use strict';
export class CacheDependencyGraph {
  analyze(records = []) {
    const nodes = new Map(records.map((record) => [record.id || record.definition?.id, record.definition || record]));
    const edges = [];
    const missing = [];
    for (const [id, definition] of nodes) {
      for (const dependency of definition.dependencies || []) {
        edges.push(Object.freeze({ from: id, to: dependency }));
        if (!nodes.has(dependency)) missing.push(Object.freeze({ from: id, dependency }));
      }
    }
    const cycles = findCycles(nodes, edges);
    return Object.freeze({ ok: missing.length === 0 && cycles.length === 0, nodes: Object.freeze([...nodes.keys()].sort()), edges: Object.freeze(edges), missing: Object.freeze(missing), cycles: Object.freeze(cycles) });
  }
}
function findCycles(nodes, edges) {
  const adjacency = new Map([...nodes.keys()].map((id) => [id, []]));
  for (const edge of edges) if (adjacency.has(edge.from)) adjacency.get(edge.from).push(edge.to);
  const state = new Map(); const stack = []; const cycles = [];
  const visit = (id) => {
    if (state.get(id) === 1) { const index = stack.indexOf(id); cycles.push(Object.freeze([...stack.slice(index), id])); return; }
    if (state.get(id) === 2) return;
    state.set(id, 1); stack.push(id);
    for (const next of adjacency.get(id) || []) if (adjacency.has(next)) visit(next);
    stack.pop(); state.set(id, 2);
  };
  for (const id of adjacency.keys()) visit(id);
  return cycles;
}
export default CacheDependencyGraph;
