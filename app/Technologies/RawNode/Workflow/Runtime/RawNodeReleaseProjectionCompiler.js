'use strict';

import {
  deepFreeze,
  hmacSha256,
  sha256,
  stableStringify,
} from '#app/Workflow/Support/canonical.js';
import { WorkflowValidationError } from '#app/Workflow/Errors/WorkflowErrors.js';
import { REQUIRED_RELEASE_REVIEWS } from './RawNodeReleaseRequirementEvaluator.js';

export class RawNodeReleaseProjectionCompiler {
  constructor(options = {}) {
    this.secret = options.secret || null;
    this.production = options.production === true;
    if (this.production && String(this.secret || '').length < 32) {
      throw new WorkflowValidationError(
        'A purpose-specific RAWNODE_RELEASE_WORKFLOW_PROJECTION_SECRET is required in production.',
        { code: 'RAWNODE_RELEASE_PROJECTION_SECRET_REQUIRED', status: 500 },
      );
    }
  }

  compile({ instance, definition, subject, snapshot }) {
    const releaseTransition = [...(snapshot.transitions || [])]
      .reverse()
      .find((entry) => (
        entry.transitionId === 'release'
        && entry.to === 'RELEASED'
      ));
    const approval = [...(snapshot.approvals || [])]
      .reverse()
      .find((entry) => (
        entry.kind === 'rawnode-release'
        && entry.outcome === 'approved'
        && entry.subjectRevision === instance.subjectRevision
      ));
    const releaseDecision = [...(snapshot.decisions || [])]
      .reverse()
      .find((entry) => (
        entry.kind === 'rawnode-release-issued'
        && entry.outcome === 'approved'
        && entry.subjectRevision === instance.subjectRevision
      ));
    const failures = [];

    if (instance.state !== 'RELEASED') failures.push('instance-state');
    if (!releaseTransition) failures.push('release-transition');
    if (!approval) failures.push('release-approval');
    if (!releaseDecision) failures.push('release-decision');
    for (const stage of REQUIRED_RELEASE_REVIEWS) {
      if (!(snapshot.reviews || []).some((entry) => (
        entry.stage === stage
        && entry.outcome === 'approved'
        && entry.subjectRevision === instance.subjectRevision
      ))) failures.push(`review:${stage}`);
    }
    if (subject.revisionId !== instance.subjectRevision || subject.fingerprint !== instance.subjectFingerprint) {
      failures.push('subject-revision');
    }
    if (definition.fingerprint !== instance.definitionFingerprint) failures.push('definition-fingerprint');
    if (!subject.approvalReady) failures.push('subject-approval-readiness');

    if (failures.length) {
      throw new WorkflowValidationError(
        'The workflow history does not authorize a public RawNode release projection.',
        { code: 'RAWNODE_RELEASE_PUBLIC_PROJECTION_DENIED', details: { failures } },
      );
    }

    const projection = {
      schemaVersion: 1,
      id: `projection:${instance.subjectId}:${instance.subjectRevision}`,
      workflowInstanceId: instance.id,
      workflowDefinition: `${definition.id}@${definition.version}`,
      workflowFingerprint: definition.fingerprint,
      subjectType: instance.subjectType,
      subjectId: instance.subjectId,
      subjectRevision: instance.subjectRevision,
      subjectFingerprint: instance.subjectFingerprint,
      version: subject.version,
      title: subject.title,
      summary: subject.summary,
      canonicalPath: subject.canonicalPath,
      sourceRevision: subject.sourceRevision,
      buildIdentity: subject.buildIdentity,
      scope: {
        included: [...subject.includedScope],
        excluded: [...subject.excludedScope],
      },
      compatibility: {
        status: subject.compatibilityStatus,
        profiles: [...subject.compatibilityProfiles],
        migrationRequired: subject.migrationRequired,
      },
      evidence: {
        security: [...subject.securityEvidenceIds],
        correctness: [...subject.correctnessEvidenceIds],
        benchmarkMethodologies: [...subject.benchmarkMethodologyIds],
        benchmarkResults: [...subject.benchmarkResultIds],
        productionValidations: [...subject.approvedProductionValidationIds],
      },
      rollback: {
        status: subject.rollbackStatus,
        procedure: subject.rollbackProcedure,
      },
      limitations: [...subject.limitations],
      approvedAt: approval.createdAt,
      approvedBy: approval.actorId,
      releasedAt: releaseTransition.occurredAt,
      releasedBy: releaseTransition.actorId,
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

export default RawNodeReleaseProjectionCompiler;
