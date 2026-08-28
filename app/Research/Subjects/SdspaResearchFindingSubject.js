'use strict';

import FPL_KNOWLEDGE_REGISTRY from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';
import { deepFreeze, sha256, stableValue } from '#app/Workflow/Support/canonical.js';
import { WorkflowNotFoundError } from '#app/Workflow/Errors/WorkflowErrors.js';

export const DEFAULT_RESEARCH_PROJECT_ID = 'fpl-rp-2026-001';
export const DEFAULT_RESEARCH_FINDING_ID = 'fpl-fd-2026-001';

export function resolveSdspaResearchFindingSubject(
  subjectId = DEFAULT_RESEARCH_FINDING_ID,
) {
  let finding = FPL_KNOWLEDGE_REGISTRY.byId(subjectId);
  if (finding?.type === 'research-project') {
    const findingId = finding.relationships?.findings?.[0];
    finding = findingId ? FPL_KNOWLEDGE_REGISTRY.byId(findingId) : null;
  }
  if (!finding || finding.type !== 'finding') {
    throw new WorkflowNotFoundError(
      `Research finding subject '${subjectId}' was not found.`,
      { code: 'RESEARCH_WORKFLOW_SUBJECT_NOT_FOUND' },
    );
  }

  const projectId = finding.relationships?.projects?.[0] || null;
  const questionId = finding.relationships?.questions?.[0] || null;
  const investigationId = finding.relationships?.investigations?.[0] || null;
  const project = projectId ? FPL_KNOWLEDGE_REGISTRY.byId(projectId) : null;
  const question = questionId ? FPL_KNOWLEDGE_REGISTRY.byId(questionId) : null;
  const investigation = investigationId ? FPL_KNOWLEDGE_REGISTRY.byId(investigationId) : null;
  const revision = finding.revisions.at(-1);
  const authorId = 'ericson-weah';

  const fingerprintSource = {
    findingId: finding.id,
    revisionId: revision.id,
    revisionNumber: revision.number,
    title: finding.title,
    summary: finding.summary,
    status: finding.status,
    findingStatement: finding.data?.findingStatement || null,
    supportedClaims: finding.data?.supportedClaims || [],
    unsupportedClaims: finding.data?.unsupportedClaims || [],
    limitations: finding.data?.limitations || [],
    evidence: finding.relationships?.evidence || [],
    projectRevision: project?.revisions?.at(-1)?.id || null,
    questionRevision: question?.revisions?.at(-1)?.id || null,
    investigationRevision: investigation?.revisions?.at(-1)?.id || null,
  };

  return deepFreeze({
    type: 'research-finding',
    id: finding.id,
    revisionId: revision.id,
    revisionNumber: revision.number,
    fingerprint: sha256(stableValue(fingerprintSource)),
    title: finding.title,
    summary: finding.summary,
    canonicalPath: finding.canonicalPath,
    status: finding.status,
    authorId,
    projectId,
    questionId,
    investigationId,
    question: question?.data?.question || question?.title || null,
    questionRationale: question?.data?.rationale || null,
    methodology: deepFreeze([...(project?.data?.methodology || [])]),
    supportedClaims: deepFreeze([...(finding.data?.supportedClaims || [])]),
    unsupportedClaims: deepFreeze([...(finding.data?.unsupportedClaims || [])]),
    findingStatement: finding.data?.findingStatement || null,
    limitations: deepFreeze([...(finding.data?.limitations || [])]),
    technologyInput: deepFreeze([...(finding.data?.technologyInput || [])]),
    evidenceIds: deepFreeze([...(finding.relationships?.evidence || [])]),
    artifactIds: deepFreeze([...(finding.relationships?.artifacts || [])]),
    evidenceCount: finding.relationships?.evidence?.length || 0,
    artifactCount: finding.relationships?.artifacts?.length || 0,
    finding,
    project,
    questionRecord: question,
    investigation,
  });
}

export default resolveSdspaResearchFindingSubject;
