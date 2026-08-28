'use strict';

export function researchWorkflowInstanceId(subjectId) {
  return `wf-research-${String(subjectId).trim().toLowerCase()}`;
}
