'use strict';
export class UdpGraphAnalyzer {
  analyze(registry, { graph } = {}) {
    const issues = [];
    const ids = new Set(registry.all().flatMap((entry) => [`${entry.kind}:${entry.id}`, entry.id]));
    for (const edge of graph?.edges || []) {
      if (edge.type === 'compiles-to') continue;
      if (!ids.has(edge.to)) issues.push({ code:'UDP_DEPENDENCY_UNRESOLVED', severity:'warning', from:edge.from, to:edge.to, message:`UDP dependency [${edge.to}] is unresolved.` });
    }
    return { ok:true, issues, nodes:graph?.nodes?.length || 0, edges:graph?.edges?.length || 0 };
  }
}
export default UdpGraphAnalyzer;
