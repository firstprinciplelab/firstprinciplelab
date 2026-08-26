'use strict';

import { deepFreeze, errorRecord } from '../support/safe.js';

export class TopologyAnalyzer {
  constructor(options = {}) { this.manager = options.manager; }
  async analyze(options = {}) {
    const manager = this.manager;
    const services = [];
    const edges = [];
    const missing = [];
    for (const definition of manager.contracts.list()) {
      let instances = [];
      try { instances = await manager.discovery.resolve(definition.name, { required: false, includeDraining: true, refresh: options.refresh === true }); }
      catch (error) { instances = []; missing.push({ service: definition.name, type: 'discovery-error', error: errorRecord(error) }); }
      const operations = [...definition.operations.values()].map((operation) => ({
        name: operation.name, kind: operation.kind, transports: [...operation.transports], idempotent: operation.idempotent,
      }));
      services.push({
        name: definition.name, version: definition.version, contractHash: definition.contractHash,
        state: instances.length ? 'available' : manager.host.services.has(definition.name) ? 'local' : 'unavailable',
        operations, instances: options.includeInstances === false ? undefined : instances.map((instance) => instance.toJSON()),
      });
      for (const dependency of definition.dependencies) {
        edges.push({ from: definition.name, to: dependency.service, version: dependency.version, optional: dependency.optional });
        if (!manager.contracts.service(dependency.service, { required: false }) && !dependency.optional) missing.push({ service: definition.name, dependency: dependency.service, type: 'contract' });
      }
    }
    const cycles = findCycles(services.map((entry) => entry.name), edges);
    return deepFreeze({
      ok: missing.length === 0 && cycles.length === 0,
      generatedAt: Date.now(), services, edges, missing, cycles,
      summary: { services: services.length, operations: services.reduce((sum, entry) => sum + entry.operations.length, 0), edges: edges.length, instances: services.reduce((sum, entry) => sum + (entry.instances?.length || 0), 0) },
    });
  }
}
function findCycles(nodes, edges) { const graph = new Map(nodes.map((node) => [node, []])); for (const edge of edges) graph.get(edge.from)?.push(edge.to); const visiting = new Set(); const visited = new Set(); const cycles = []; const stack = []; const walk = (node) => { if (visiting.has(node)) { const index = stack.indexOf(node); cycles.push([...stack.slice(index), node]); return; } if (visited.has(node)) return; visiting.add(node); stack.push(node); for (const child of graph.get(node) || []) if (graph.has(child)) walk(child); stack.pop(); visiting.delete(node); visited.add(node); }; for (const node of graph.keys()) walk(node); return cycles; }
export default TopologyAnalyzer;
