'use strict';

import { WorkflowValidationError } from '../Errors/WorkflowErrors.js';

const REVIEW_STAGES = Object.freeze([
  'initial',
  'technical',
  'evidence',
  'confidentiality',
  'editorial',
]);

export class RequirementEvaluator {
  evaluate(requirements = [], context = {}) {
    const failures = [];

    for (const requirement of requirements) {
      const result = this.check(requirement, context);

      if (!result.ok) {
        failures.push({
          requirement,
          message: result.message,
        });
      }
    }

    return Object.freeze({
      ok: failures.length === 0,
      failures: Object.freeze(failures),
    });
  }

  assert(requirements, context) {
    const result = this.evaluate(requirements, context);

    if (!result.ok) {
      throw new WorkflowValidationError(
        'One or more workflow requirements were not satisfied.',
        { details: { failures: result.failures } },
      );
    }

    return true;
  }

  check(requirement, { subject, snapshot, instance } = {}) {
    if (requirement === 'subject.exists') {
      return outcome(
        Boolean(subject),
        'The publication subject could not be resolved.',
      );
    }

    if (requirement === 'subject.revision.current') {
      return outcome(
        subject?.revisionId === instance?.subjectRevision
          && subject?.fingerprint === instance?.subjectFingerprint,
        'The workflow is bound to a different publication revision.',
      );
    }

    if (requirement === 'subject.evidence.present') {
      return outcome(
        Number(subject?.evidenceCount || 0) > 0,
        'At least one evidence record is required.',
      );
    }

    if (requirement === 'reviews.all.approved') {
      return outcome(
        REVIEW_STAGES.every(
          (stage) => approvedReview(snapshot, stage),
        ),
        'All required reviews must be approved.',
      );
    }

    const review = requirement.match(
      /^reviews\.([a-z-]+)\.approved$/,
    );

    if (review) {
      return outcome(
        approvedReview(snapshot, review[1]),
        `The ${review[1]} review is not approved.`,
      );
    }

    if (requirement === 'decision.public-disclosure.approved') {
      return outcome(
        (snapshot?.decisions || []).some(
          (entry) => (
            entry.kind === 'public-disclosure'
            && entry.outcome === 'approved'
            && entry.subjectRevision === instance.subjectRevision
          ),
        ),
        'Public disclosure has not been approved for this revision.',
      );
    }

    if (requirement === 'approval.publication.approved') {
      return outcome(
        (snapshot?.approvals || []).some(
          (entry) => (
            entry.kind === 'publication'
            && entry.outcome === 'approved'
            && entry.subjectRevision === instance.subjectRevision
          ),
        ),
        'The publication revision has not been approved.',
      );
    }

    return outcome(
      false,
      `Unknown workflow requirement '${requirement}'.`,
    );
  }
}

function approvedReview(snapshot, stage) {
  return (snapshot?.reviews || []).some(
    (entry) => (
      entry.stage === stage
      && entry.outcome === 'approved'
    ),
  );
}

function outcome(ok, message) {
  return Object.freeze({
    ok: Boolean(ok),
    message: ok ? null : message,
  });
}

export default RequirementEvaluator;
