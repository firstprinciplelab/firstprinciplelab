'use strict';
export class CacheEffectivenessAnalyzer {
  analyze(metrics = {}) {
    const hits = Number(metrics.hits || metrics.hit || 0);
    const misses = Number(metrics.misses || metrics.miss || 0);
    const stale = Number(metrics.staleHits || metrics.stale || 0);
    const writes = Number(metrics.writes || metrics.puts || 0);
    const totalReads = hits + misses;
    return Object.freeze({ ok: true, hits, misses, stale, writes, totalReads, hitRatio: totalReads ? hits / totalReads : null, missRatio: totalReads ? misses / totalReads : null, staleRatio: totalReads ? stale / totalReads : null, writeAmplification: hits ? writes / hits : null });
  }
}
export default CacheEffectivenessAnalyzer;
