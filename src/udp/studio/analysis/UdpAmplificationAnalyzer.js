'use strict';
export class UdpAmplificationAnalyzer {
  analyze(_registry, context = {}) {
    const issues = [];
    for (const [name, cfg] of Object.entries(context.providerSettings?.servers || {})) {
      const handshake = cfg.handshake || {};
      const factor = Number(handshake.amp?.maxFactor ?? handshake.amplificationLimit ?? 0);
      const bytes = Number(handshake.amp?.maxBytes ?? handshake.maxUnvalidatedResponseBytes ?? 0);
      const maximum = Number(handshake.rateLimit?.maxAttempts ?? handshake.rateLimit?.max ?? 0);
      const entries = Number(handshake.rateLimit?.maxEntries ?? 0);
      if (factor > 3) issues.push({ code:'UDP_AMPLIFICATION_FACTOR_HIGH', severity:'warning', server:name, message:'Pre-validation amplification factor exceeds 3.' });
      if (bytes > 64 * 1024) issues.push({ code:'UDP_AMPLIFICATION_BYTES_HIGH', severity:'warning', server:name, message:'Pre-validation amplification byte budget exceeds 64 KiB.' });
      if (handshake.mode === 'off') issues.push({ code:'UDP_HANDSHAKE_OFF', severity:context.production?'error':'warning', server:name, message:'UDP handshake is disabled, increasing spoofing and amplification risk.' });
      if (maximum <= 0) issues.push({ code:'UDP_HANDSHAKE_RATE_UNBOUNDED', severity:'error', server:name, message:'UDP handshake rate limit is unbounded.' });
      if (entries <= 0) issues.push({ code:'UDP_HANDSHAKE_TABLE_UNBOUNDED', severity:'error', server:name, message:'UDP handshake admission table is unbounded.' });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpAmplificationAnalyzer;
