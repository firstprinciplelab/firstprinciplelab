'use strict';

import { randomUUID } from 'node:crypto';
import { stableId } from './canonical.js';

export function assetId() { return `fpl-file-${randomUUID()}`; }
export function versionId(asset, sequence) { return `${asset}-v${Number(sequence)}`; }
export function grantId(version, subjectType, subjectId) {
  return stableId('fpl-file-grant', version, subjectType, subjectId);
}
export function downloadIntentId() { return `fpl-file-download-${randomUUID()}`; }
export function acknowledgementId(version, actor, key) {
  return stableId('fpl-file-ack', version, actor, key);
}
export function auditId(resource, action, key = '') {
  return stableId('fpl-file-audit', resource, action, key || randomUUID());
}
export function outboxId(resource, event, key = '') {
  return stableId('fpl-file-outbox', resource, event, key || randomUUID());
}
export function handoffId(engagement = '', key = '') {
  return engagement && key
    ? stableId('fpl-handoff', engagement, key)
    : `fpl-handoff-${randomUUID()}`;
}
export function workflowInstanceId(version) { return stableId('wf-file', version); }
