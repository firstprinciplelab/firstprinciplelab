'use strict';

import FPL_KNOWLEDGE_REGISTRY from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';
import { deepFreeze, sha256, stableValue } from '../Support/canonical.js';
import { WorkflowNotFoundError } from '../Errors/WorkflowErrors.js';

export const DEFAULT_PUBLICATION_SUBJECT_ID = 'fpl-tr-2026-001';

export function resolveSdspaPublicationSubject(
  subjectId = DEFAULT_PUBLICATION_SUBJECT_ID,
) {
  const record = FPL_KNOWLEDGE_REGISTRY.byId(subjectId);
  if (!record || record.type !== 'publication') {
    throw new WorkflowNotFoundError(
      `Publication subject '${subjectId}' was not found.`,
      { code: 'WORKFLOW_PUBLICATION_SUBJECT_NOT_FOUND' },
    );
  }

  const revision = record.revisions.at(-1);
  const authors = record.data?.authors || [];
  const primaryAuthor = authors[0] || null;
  const authorId = primaryAuthor?.name === 'Ericson Weah'
    ? 'ericson-weah'
    : slug(primaryAuthor?.name || record.authority?.owner || 'first-principle-lab');

  const fingerprintSource = {
    id: record.id,
    revisionId: revision.id,
    revisionNumber: revision.number,
    updatedAt: record.updatedAt,
    title: record.title,
    summary: record.summary,
    status: record.status,
    abstract: record.data?.abstract || null,
    sections: record.data?.sections || [],
    evidence: record.relationships?.evidence || [],
    artifacts: record.relationships?.artifacts || [],
  };

  return deepFreeze({
    type: 'publication',
    id: record.id,
    revisionId: revision.id,
    revisionNumber: revision.number,
    fingerprint: sha256(stableValue(fingerprintSource)),
    title: record.title,
    summary: record.summary,
    canonicalPath: record.canonicalPath,
    status: record.status,
    authorId,
    authors: deepFreeze(authors),
    evidenceCount: record.relationships?.evidence?.length || 0,
    artifactCount: record.relationships?.artifacts?.length || 0,
    record,
  });
}

function slug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'first-principle-lab';
}

export default resolveSdspaPublicationSubject;
