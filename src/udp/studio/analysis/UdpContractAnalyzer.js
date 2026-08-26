'use strict';
const OPERATIONS = new Set(['datagram','command','query','event','broadcast']);
export class UdpContractAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    const strict = context.strict === true || context.compatibility?.strictConfiguration === true;
    for (const entry of registry.all()) {
      if (!OPERATIONS.has(entry.kind)) continue;
      if (!entry.path) issues.push(issue('UDP_PATH_MISSING', 'error', entry));
      if (!entry.maxPayloadBytes) issues.push(issue('UDP_PAYLOAD_LIMIT_MISSING', 'error', entry));
      if (entry.maxResponseBytes == null) issues.push(issue('UDP_RESPONSE_LIMIT_MISSING', 'error', entry));
      if (!entry.timeoutMs) issues.push(issue('UDP_DEADLINE_MISSING', strict ? 'error' : 'warning', entry));
      if (entry.kind === 'query' && entry.response !== 'required') issues.push(issue('UDP_QUERY_RESPONSE_REQUIRED', 'error', entry));
      if (entry.response === 'required' && entry.correlation === 'none') issues.push(issue('UDP_RESPONSE_CORRELATION_MISSING', 'error', entry));
      if (entry.mutates && !entry.schema) issues.push(issue('UDP_MUTATION_SCHEMA_MISSING', strict ? 'error' : 'warning', entry));
      if (entry.mutates && entry.idempotency?.enabled !== true) issues.push(issue('UDP_IDEMPOTENCY_REQUIRED', strict ? 'error' : 'warning', entry));
      if (entry.direction === 'server-to-client' && !['event','broadcast'].includes(entry.kind)) issues.push(issue('UDP_DIRECTION_KIND_INVALID', 'error', entry));
      if (entry.kind === 'datagram' && entry.response !== 'none' && entry.correlation === 'none') issues.push(issue('UDP_DATAGRAM_RESPONSE_UNCORRELATED', 'error', entry));
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues, definitions: registry.all().length };
  }
}
function issue(code, severity, entry) { return { code, severity, definition: entry.id, message: `UDP contract [${entry.id}] violates [${code}].` }; }
export default UdpContractAnalyzer;
