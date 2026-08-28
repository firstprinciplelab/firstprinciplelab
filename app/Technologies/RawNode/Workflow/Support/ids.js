'use strict';

export function rawNodeReleaseWorkflowInstanceId(subjectId) {
  return `wf-rawnode-release-${String(subjectId || 'candidate')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}`;
}

export default rawNodeReleaseWorkflowInstanceId;
