'use strict';
import { deepFreeze } from '../support/index.js';
export class UdpWireCompatibilityCompiler {
  compare(previous, current) {
    const issues = [];
    const before = new Map((previous?.operations || previous?.routes || []).map((entry) => [entry.id || entry.name, entry]));
    const after = new Map((current?.operations || current?.routes || []).map((entry) => [entry.id || entry.name, entry]));
    for (const [id, left] of before) {
      const right = after.get(id);
      if (!right) {
        issues.push({ code: 'UDP_OPERATION_REMOVED', severity: 'breaking', operation: id, message: `UDP operation [${id}] was removed.` });
        continue;
      }
      breaking(issues, id, 'path', left.path, right.path);
      breaking(issues, id, 'direction', left.direction, right.direction);
      if (left.response !== 'required' && right.response === 'required') issues.push(breakingIssue('UDP_RESPONSE_BECAME_REQUIRED', id, `UDP response became required for [${id}].`));
      if (left.reliability !== right.reliability) issues.push(breakingIssue('UDP_RELIABILITY_CHANGED', id, `UDP reliability changed for [${id}].`));
      if (left.correlation !== right.correlation) issues.push(breakingIssue('UDP_CORRELATION_CHANGED', id, `UDP correlation changed for [${id}].`));
      if (left.replay !== right.replay) issues.push(breakingIssue('UDP_REPLAY_POLICY_CHANGED', id, `UDP replay policy changed for [${id}].`));
      if ((right.maxPayloadBytes || 0) < (left.maxPayloadBytes || 0)) issues.push(breakingIssue('UDP_PAYLOAD_LIMIT_REDUCED', id, `UDP payload limit was reduced for [${id}].`));
      if ((right.maxResponseBytes || 0) < (left.maxResponseBytes || 0)) issues.push(breakingIssue('UDP_RESPONSE_LIMIT_REDUCED', id, `UDP response limit was reduced for [${id}].`));
      if (left.security?.encryption !== 'required' && right.security?.encryption === 'required') issues.push(breakingIssue('UDP_ENCRYPTION_NOW_REQUIRED', id, `UDP encryption is now required for [${id}].`));
      if (left.security?.validatedPeer !== true && right.security?.validatedPeer === true) issues.push(breakingIssue('UDP_VALIDATED_PEER_NOW_REQUIRED', id, `Validated peers are now required for [${id}].`));
      if ((left.codec || 'auto') !== (right.codec || 'auto')) issues.push(breakingIssue('UDP_CODEC_CHANGED', id, `UDP codec changed for [${id}].`));
    }
    for (const id of after.keys()) {
      if (!before.has(id)) issues.push({ code: 'UDP_OPERATION_ADDED', severity: 'compatible', operation: id, message: `UDP operation [${id}] was added.` });
    }
    return deepFreeze({ compatible: !issues.some((entry) => entry.severity === 'breaking'), issues });
  }
}
function breakingIssue(code, operation, message) { return { code, severity: 'breaking', operation, message }; }
function breaking(issues, id, field, left, right) {
  if ((left ?? null) !== (right ?? null)) issues.push({ code: `UDP_${field.toUpperCase()}_CHANGED`, severity: 'breaking', operation: id, field, before: left ?? null, after: right ?? null, message: `UDP field [${field}] changed for [${id}].` });
}
export default UdpWireCompatibilityCompiler;
