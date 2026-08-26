'use strict';
export class DataDependencyGraph {
  build(definitions = []) {
    const nodes = definitions.map((entry) => entry.definition || entry);
    const ids = new Set(nodes.map((entry) => `${entry.kind}:${entry.id}`));
    const edges = []; const missing = [];
    for (const node of nodes) {
      for (const target of dependencies(node)) {
        const normalized = target.includes(':') ? target : `model:${target}`;
        const edge = Object.freeze({ from: `${node.kind}:${node.id}`, to: normalized });
        if (ids.has(normalized)) edges.push(edge); else missing.push(edge);
      }
    }
    const cycles = detectCycles([...ids], edges);
    return Object.freeze({ ok: !missing.length && !cycles.length, nodes: Object.freeze([...ids].sort()), edges: Object.freeze(edges), missing: Object.freeze(missing), cycles: Object.freeze(cycles) });
  }
}
function dependencies(node) {
  const output = [];
  if (node.kind === 'model') for (const relation of Object.values(node.relations || {})) if (relation?.model || relation?.target) output.push(relation.model || relation.target);
  if (node.kind === 'relation') { if (node.source) output.push(node.source); if (node.target) output.push(node.target); }
  for (const key of ['model', 'source']) if (typeof node[key] === 'string') output.push(node[key]);
  return [...new Set(output.map(String))];
}
function detectCycles(nodes, edges) {
  const graph = new Map(nodes.map((node) => [node, []])); for (const edge of edges) graph.get(edge.from)?.push(edge.to);
  const visiting = new Set(); const visited = new Set(); const cycles = [];
  function visit(node, stack = []) { if (visiting.has(node)) { cycles.push([...stack.slice(stack.indexOf(node)), node]); return; } if (visited.has(node)) return; visiting.add(node); for (const child of graph.get(node) || []) visit(child, [...stack, node]); visiting.delete(node); visited.add(node); }
  for (const node of nodes) visit(node, []); return cycles;
}
export default DataDependencyGraph;
