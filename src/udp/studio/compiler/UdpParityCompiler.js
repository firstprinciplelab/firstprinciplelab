'use strict';
import { deepFreeze } from '../support/index.js';
export class UdpParityCompiler {
  compare(server, client) {
    const issues = [];
    const serverRoutes = new Map((server?.routes || server?.operations || []).map((entry) => [entry.id || entry.name, entry]));
    const clientRoutes = new Map((client?.routes || []).map((entry) => [entry.id || entry.name, entry]));

    for (const [id, left] of serverRoutes) {
      const right = clientRoutes.get(id);
      if (!right) {
        if (left.client?.required !== false) {
          issues.push(issue('UDP_CLIENT_ROUTE_MISSING', 'error', id, `Client route [${id}] is missing.`));
        }
        continue;
      }
      check(issues, id, 'path', left.path, right.path);
      check(issues, id, 'direction', left.direction, right.direction);
      check(issues, id, 'reliability', normalizeReliability(left.reliability), normalizeReliability(right.reliability));
      check(issues, id, 'response', left.response, right.response);
      check(issues, id, 'correlation', left.correlation, right.correlation);
      check(issues, id, 'replay', left.replay, right.replay);
      check(issues, id, 'delivery', left.delivery || null, right.delivery || right.metadata?.delivery || null);
      check(issues, id, 'version', left.version || left.metadata?.contractVersion, right.version || right.metadata?.contractVersion);
      check(issues, id, 'codec', left.codec || null, right.codec || right.metadata?.codec || null);
      check(issues, id, 'validatedPeer', Boolean(left.security?.validatedPeer), Boolean(right.security?.validatedPeer));
      check(issues, id, 'encryption', left.security?.encryption || 'inherit', right.security?.encryption || 'inherit');

      if ((right.maxPayloadBytes || 0) > (left.maxPayloadBytes || 0)) {
        issues.push(issue('UDP_PAYLOAD_LIMIT_INCOMPATIBLE', 'error', id, `Client payload limit for [${id}] exceeds the server limit.`, { server: left.maxPayloadBytes, client: right.maxPayloadBytes }));
      }
      if ((left.maxResponseBytes || 0) > 0 && (right.maxResponseBytes || 0) < (left.maxResponseBytes || 0)) {
        issues.push(issue('UDP_RESPONSE_LIMIT_INCOMPATIBLE', 'error', id, `Client response limit for [${id}] is smaller than the server contract.`, { server: left.maxResponseBytes, client: right.maxResponseBytes }));
      }
      if ((right.timeoutMs || 0) > 0 && (left.timeoutMs || 0) > 0 && (right.timeoutMs || 0) < (left.timeoutMs || 0)) {
        issues.push(issue('UDP_DEADLINE_INCOMPATIBLE', 'warning', id, `Client timeout for [${id}] is shorter than the server deadline.`, { server: left.timeoutMs, client: right.timeoutMs }));
      }
      if (Boolean(left.idempotency?.enabled) !== Boolean(right.idempotency?.enabled)) {
        issues.push(issue('UDP_IDEMPOTENCY_PARITY', 'error', id, `UDP idempotency contract differs for [${id}].`));
      }
      if ((left.idempotency?.key || null) !== (right.idempotency?.key || null)) {
        issues.push(issue('UDP_IDEMPOTENCY_KEY_PARITY', 'error', id, `UDP idempotency key differs for [${id}].`));
      }
    }
    for (const id of clientRoutes.keys()) {
      if (!serverRoutes.has(id)) issues.push(issue('UDP_SERVER_ROUTE_MISSING', 'error', id, `Server route [${id}] is missing.`));
    }
    return deepFreeze({
      ok: !issues.some((entry) => entry.severity === 'error'),
      issues,
      serverRoutes: serverRoutes.size,
      clientRoutes: clientRoutes.size,
    });
  }
}
function normalizeReliability(value) { return value === 'inherit' ? 'inherited' : String(value || 'inherited'); }
function issue(code, severity, operation, message, details = {}) { return { code, severity, operation, message, ...details }; }
function check(issues, id, field, left, right) {
  if ((left ?? null) !== (right ?? null)) {
    issues.push(issue(`UDP_PARITY_${field.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`, 'error', id, `UDP parity mismatch for [${id}] field [${field}].`, { field, server: left ?? null, client: right ?? null }));
  }
}
export default UdpParityCompiler;
