'use strict';

import {
  deepFreeze,
  hmacSha256,
  sha256,
  stableStringify,
} from '#app/Workflow/Support/canonical.js';
import { WorkflowValidationError } from '#app/Workflow/Errors/WorkflowErrors.js';

const REQUIRED_REVIEWS = Object.freeze([
  'research-methodology',
  'research-evidence',
  'research-technical',
  'research-confidentiality',
]);

export class VerifiedFindingProjectionCompiler {
  constructor(options = {}) {
    this.secret = options.secret || null;
    this.production = options.production === true;
    if (this.production && String(this.secret || '').length < 32) {
      throw new WorkflowValidationError(
        'A purpose-specific RESEARCH_WORKFLOW_PROJECTION_SECRET is required in production.',
        { code: 'RESEARCH_PROJECTION_SECRET_REQUIRED', status: 500 },
      );
    }
  }

  compile({ instance, definition, subject, snapshot }) {
    const routeTransition = [...(snapshot.transitions || [])]
      .reverse()
      .find((entry) => (
        entry.transitionId === 'route_to_publication'
        && entry.to === 'PUBLICATION_INPUT'
      ));
    const reviews = snapshot.reviews || [];
    const decisions = snapshot.decisions || [];
    const failures = [];

    if (instance.state !== 'PUBLICATION_INPUT') failures.push('instance-state');
    if (!routeTransition) failures.push('publication-input-transition');
    for (const stage of REQUIRED_REVIEWS) {
      if (!reviews.some((entry) => entry.stage === stage && entry.outcome === 'approved')) {
        failures.push(`review:${stage}`);
      }
    }

    const outcomeDecision = [...decisions].reverse().find((entry) => (
      String(entry.kind || '').startsWith('finding-outcome:')
      && entry.outcome === 'approved'
      && entry.subjectRevision === instance.subjectRevision
    ));
    if (!outcomeDecision) failures.push('finding-outcome');
    if (subject.revisionId !== instance.subjectRevision || subject.fingerprint !== instance.subjectFingerprint) {
      failures.push('subject-revision');
    }
    if (definition.fingerprint !== instance.definitionFingerprint) failures.push('definition-fingerprint');

    if (failures.length) {
      throw new WorkflowValidationError(
        'The workflow history does not authorize a public research-finding projection.',
        { code: 'RESEARCH_PUBLIC_PROJECTION_DENIED', details: { failures } },
      );
    }

    const classification = String(outcomeDecision.kind).split(':').at(-1);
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
      projectId: subject.projectId,
      questionId: subject.questionId,
      investigationId: subject.investigationId,
      canonicalPath: subject.canonicalPath,
      title: subject.title,
      summary: subject.summary,
      classification,
      findingStatement: subject.findingStatement,
      supportedClaims: [...subject.supportedClaims],
      unsupportedClaims: [...subject.unsupportedClaims],
      limitations: [...subject.limitations],
      evidenceIds: [...subject.evidenceIds],
      routedAt: routeTransition.occurredAt,
      routedBy: routeTransition.actorId,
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

export default VerifiedFindingProjectionCompiler;
