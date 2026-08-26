'use strict';
export class UdpReassemblyAnalyzer {
  analyze(_registry, context = {}) {
    const issues = [];
    for (const [name, cfg] of Object.entries(context.providerSettings?.servers || {})) {
      const peer = cfg.peer || {};
      const sessions = Number(cfg.session?.maxSessions || 0);
      const buckets = Number(peer.maxReassemblyBuckets || 0);
      const bytes = Number(peer.maxReassemblyBytes || 0);
      const budget = Number(cfg.limits?.memoryBudgetBytes || 0);
      const theoretical = sessions > 0 && buckets > 0 && bytes > 0 ? sessions * buckets * bytes : 0;
      if (theoretical > 0 && budget > 0 && theoretical > budget * 100) issues.push({ code:'UDP_REASSEMBLY_THEORETICAL_PRESSURE', severity:'warning', server:name, theoreticalBytes:theoretical, budgetBytes:budget, message:'Worst-case reassembly pressure greatly exceeds the configured global memory budget; admission must carry the safety guarantee.' });
      if (!peer.reassemblyTimeout) issues.push({ code:'UDP_REASSEMBLY_TIMEOUT_MISSING', severity:'error', server:name, message:'UDP reassembly timeout is missing.' });
      if (!peer.maxReassemblyBuckets || !peer.maxReassemblyParts || !peer.maxReassemblyBytes) issues.push({ code:'UDP_REASSEMBLY_BOUNDS_MISSING', severity:'error', server:name, message:'UDP reassembly buckets, parts, and bytes must all be bounded.' });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpReassemblyAnalyzer;
