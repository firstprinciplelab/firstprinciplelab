'use strict';
export class UdpReliabilityAnalyzer {
  analyze(registry) {
    const issues = [];
    for (const entry of registry.all()) {
      if (entry.kind === 'reliability') {
        if (entry.maxChunkSize > entry.maxMessageSize) issues.push(i('UDP_CHUNK_EXCEEDS_MESSAGE','error',entry));
        if (entry.initialRtoMs < entry.minRtoMs || entry.initialRtoMs > entry.maxRtoMs) issues.push(i('UDP_RTO_RANGE_INVALID','error',entry));
        if (entry.ackDelayMs >= entry.maxRtoMs) issues.push(i('UDP_ACK_DELAY_TOO_LARGE','warning',entry));
        if (entry.maxPending <= 0 || entry.maxQueue <= 0) issues.push(i('UDP_RELIABILITY_QUEUE_UNBOUNDED','error',entry));
      }
      if (['command','query'].includes(entry.kind) && entry.reliability === 'unreliable') issues.push(i('UDP_CONTROL_OPERATION_UNRELIABLE','warning',entry));
      if (entry.delivery === 'session-reliable' && entry.reliability === 'unreliable') issues.push(i('UDP_DELIVERY_RELIABILITY_CONFLICT','error',entry));
      if (entry.delivery === 'best-effort' && entry.response === 'required') issues.push(i('UDP_REQUIRED_RESPONSE_BEST_EFFORT','warning',entry));
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
function i(code, severity, entry) { return { code, severity, definition: entry.id, message: `UDP reliability contract [${entry.id}] violates [${code}].` }; }
export default UdpReliabilityAnalyzer;
