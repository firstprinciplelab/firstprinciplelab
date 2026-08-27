'use strict';

import { randomUUID } from 'node:crypto';

export function workflowId(prefix = 'wf') {
  return `${String(prefix).replace(/[^a-z0-9_-]/gi, '-').toLowerCase()}-${randomUUID()}`;
}

export function publicationWorkflowInstanceId(subjectId) {
  return `wf-publication-${String(subjectId).trim().toLowerCase()}`;
}

export function idempotencyKey(prefix = 'workflow') {
  return `${prefix}:${randomUUID()}`;
}
