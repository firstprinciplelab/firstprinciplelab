'use strict';

import {
  deepFreeze,
  hmacSha256,
  sha256,
  stableStringify,
} from '../Support/canonical.js';
import { WorkflowValidationError } from '../Errors/WorkflowErrors.js';

const REQUIRED_REVIEWS = Object.freeze([
  'initial',
  'technical',
  'evidence',
  'confidentiality',
  'editorial',
]);

export class PublicProjectionCompiler {
  constructor(options = {}) {
    this.secret = options.secret || null;
    this.production = options.production === true;

    if (
      this.production
      && String(this.secret || '').length < 32
    ) {
      throw new WorkflowValidationError(
        'A purpose-specific WORKFLOW_PROJECTION_SECRET is required in production.',
        {
          code: 'WORKFLOW_PROJECTION_SECRET_REQUIRED',
          status: 500,
        },
      );
    }
  }

  compile({ instance, definition, subject, snapshot }) {
    const publishTransition = [
      ...(snapshot.transitions || []),
    ]
      .reverse()
      .find(
        (entry) => (
          entry.transitionId === 'publish'
          && entry.to === 'PUBLISHED'
        ),
      );

    const reviews = snapshot.reviews || [];
    const decisions = snapshot.decisions || [];
    const approvals = snapshot.approvals || [];
    const failures = [];

    if (instance.state !== 'PUBLISHED') {
      failures.push('instance-state');
    }

    if (!publishTransition) {
      failures.push('publish-transition');
    }

    for (const stage of REQUIRED_REVIEWS) {
      if (
        !reviews.some(
          (entry) => (
            entry.stage === stage
            && entry.outcome === 'approved'
          ),
        )
      ) {
        failures.push(`review:${stage}`);
      }
    }

    if (
      !decisions.some(
        (entry) => (
          entry.kind === 'public-disclosure'
          && entry.outcome === 'approved'
          && entry.subjectRevision === instance.subjectRevision
        ),
      )
    ) {
      failures.push('public-disclosure');
    }

    if (
      !approvals.some(
        (entry) => (
          entry.kind === 'publication'
          && entry.outcome === 'approved'
          && entry.subjectRevision === instance.subjectRevision
        ),
      )
    ) {
      failures.push('publication-approval');
    }

    if (
      subject.revisionId !== instance.subjectRevision
      || subject.fingerprint !== instance.subjectFingerprint
    ) {
      failures.push('subject-revision');
    }

    if (
      definition.fingerprint
      !== instance.definitionFingerprint
    ) {
      failures.push('definition-fingerprint');
    }

    if (failures.length) {
      throw new WorkflowValidationError(
        'The workflow history does not authorize a public publication projection.',
        {
          code: 'WORKFLOW_PUBLIC_PROJECTION_DENIED',
          details: { failures },
        },
      );
    }

    const projection = {
      schemaVersion: 1,
      id:
        `projection:${instance.subjectId}:${instance.subjectRevision}`,
      workflowInstanceId: instance.id,
      workflowDefinition:
        `${definition.id}@${definition.version}`,
      workflowFingerprint: definition.fingerprint,
      subjectType: instance.subjectType,
      subjectId: instance.subjectId,
      subjectRevision: instance.subjectRevision,
      subjectFingerprint: instance.subjectFingerprint,
      canonicalPath: subject.canonicalPath,
      title: subject.title,
      summary: subject.summary,
      status: 'published',
      publishedAt: publishTransition.occurredAt,
      publishedBy: publishTransition.actorId,
      approvalId:
        approvals.find(
          (entry) => (
            entry.kind === 'publication'
            && entry.outcome === 'approved'
          ),
        )?.id || null,
      auditHead: snapshot.audit.at(-1)?.hash || null,
    };

    const canonical = stableStringify(projection);

    return deepFreeze({
      ...projection,
      fingerprint: sha256(canonical),
      signature: hmacSha256(this.secret, canonical),
    });
  }
}

export default PublicProjectionCompiler;
