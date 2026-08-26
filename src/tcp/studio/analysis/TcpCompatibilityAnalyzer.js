'use strict';

function issue(code, operation, message, details = {}) {
  return {
    code,
    severity: 'error',
    operation,
    message,
    ...details,
  };
}

export class TcpCompatibilityAnalyzer {
  compare(previous, current) {
    const issues = [];
    const oldMap = new Map(
      (previous?.operations || []).map((entry) => [entry.id, entry]),
    );
    const newMap = new Map(
      (current?.operations || []).map((entry) => [entry.id, entry]),
    );

    for (const [id, oldValue] of oldMap) {
      const next = newMap.get(id);

      if (!next) {
        issues.push(issue(
          'TCP_OPERATION_REMOVED',
          id,
          `Operation [${id}] was removed.`,
        ));
        continue;
      }

      if (
        next.event !== oldValue.event
        || next.path !== oldValue.path
        || next.method !== oldValue.method
      ) {
        issues.push(issue(
          'TCP_WIRE_IDENTITY_CHANGED',
          id,
          `Wire identity for [${id}] changed.`,
        ));
      }

      if (next.direction !== oldValue.direction) {
        issues.push(issue(
          'TCP_DIRECTION_CHANGED',
          id,
          `Direction for [${id}] changed.`,
        ));
      }

      if (
        next.acknowledgement?.mode
        !== oldValue.acknowledgement?.mode
      ) {
        issues.push(issue(
          'TCP_ACK_MODE_CHANGED',
          id,
          `Acknowledgement mode for [${id}] changed.`,
        ));
      }

      if (
        Number(next.maxPayloadBytes || 0)
        < Number(oldValue.maxPayloadBytes || 0)
      ) {
        issues.push(issue(
          'TCP_PAYLOAD_LIMIT_REDUCED',
          id,
          `Payload limit for [${id}] was reduced.`,
          {
            previous: oldValue.maxPayloadBytes || 0,
            current: next.maxPayloadBytes || 0,
          },
        ));
      }

      if (
        Number(next.maxResponseBytes || 0)
        < Number(oldValue.maxResponseBytes || 0)
      ) {
        issues.push(issue(
          'TCP_RESPONSE_LIMIT_REDUCED',
          id,
          `Response limit for [${id}] was reduced.`,
          {
            previous: oldValue.maxResponseBytes || 0,
            current: next.maxResponseBytes || 0,
          },
        ));
      }
    }

    return {
      ok: issues.length === 0,
      issues,
      previousOperations: oldMap.size,
      currentOperations: newMap.size,
    };
  }
}

export default TcpCompatibilityAnalyzer;
