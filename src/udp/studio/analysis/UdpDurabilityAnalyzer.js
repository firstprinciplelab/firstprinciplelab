'use strict';
export class UdpDurabilityAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    const redis = Boolean(context.integrations?.redis?.bound || context.integrations?.redis?.available || context.integrations?.redis === true);
    const events = Boolean(context.integrations?.events?.bound || context.integrations?.events?.available || context.integrations?.events === true);
    for (const entry of registry.all()) {
      if (entry.kind === 'durability') {
        if (!entry.stream) issues.push({ code:'UDP_DURABILITY_STREAM_MISSING', severity:'error', definition:entry.id, message:'UDP durability stream is missing.' });
        if (!entry.deadLetterStream) issues.push({ code:'UDP_DEAD_LETTER_STREAM_MISSING', severity:'error', definition:entry.id, message:'UDP dead-letter stream is missing.' });
        if (entry.maxAttempts < 1) issues.push({ code:'UDP_DURABILITY_ATTEMPTS_INVALID', severity:'error', definition:entry.id, message:'UDP durability max attempts must be positive.' });
      }
      if (entry.durability?.required && !redis && !events) issues.push({ code:'UDP_REQUIRED_DURABILITY_UNAVAILABLE', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] requires durability but Events/Redis durability is unavailable.` });
      if (entry.delivery === 'durable-after-admission' && !entry.durability?.stream) issues.push({ code:'UDP_DURABLE_STREAM_UNDECLARED', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] has durable delivery without a stream.` });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpDurabilityAnalyzer;
