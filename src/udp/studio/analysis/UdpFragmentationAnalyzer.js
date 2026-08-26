'use strict';
export class UdpFragmentationAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    for (const [name, cfg] of Object.entries(context.providerSettings?.servers || {})) {
      const chunk = Number(cfg.peer?.maxChunkSize || 0);
      const packet = Number(cfg.maxPacketSize || cfg.maxPacketBytes || 0);
      const message = Number(cfg.peer?.maxMessageSize || 0);
      const parts = Number(cfg.peer?.maxReassemblyParts || 0);
      const bytes = Number(cfg.peer?.maxReassemblyBytes || 0);
      if (packet > 0 && chunk + 11 > packet) issues.push({ code:'UDP_CHUNK_PACKET_OVERFLOW', severity:'error', server:name, message:'Reliable peer chunk size plus protocol headers exceeds the datagram limit.' });
      if (chunk > 0 && message > 0 && parts > 0 && Math.ceil(message / chunk) > parts) issues.push({ code:'UDP_REASSEMBLY_PARTS_INSUFFICIENT', severity:'error', server:name, message:'Maximum reassembly parts cannot represent the maximum message size.' });
      if (bytes > 0 && message > bytes) issues.push({ code:'UDP_REASSEMBLY_BYTES_INSUFFICIENT', severity:'error', server:name, message:'Maximum reassembly bytes are smaller than the maximum logical message.' });
    }
    for (const entry of registry.all('reliability')) {
      if (entry.maxChunkSize <= 0 || entry.maxMessageSize <= 0) issues.push({ code:'UDP_FRAGMENTATION_BOUNDS_MISSING', severity:'error', definition:entry.id, message:'UDP reliability definition has invalid fragmentation bounds.' });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpFragmentationAnalyzer;
