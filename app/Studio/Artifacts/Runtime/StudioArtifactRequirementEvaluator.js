'use strict';

import { WorkflowValidationError } from '#app/Workflow/Errors/WorkflowErrors.js';

function outcome(ok, message) { return { ok: Boolean(ok), message: ok ? null : message }; }
function review(snapshot, stage) {
  return (snapshot?.reviews || []).some((entry) => entry.stage === stage && entry.outcome === 'approved');
}

export class StudioArtifactRequirementEvaluator {
  constructor(options = {}) {
    this.classification = options.classification;
  }

  assert(requirements = [], context = {}) {
    const failures = requirements.map((name) => ({ name, ...this.check(name, context) })).filter((item) => !item.ok);
    if (failures.length) {
      throw new WorkflowValidationError('One or more file workflow requirements were not satisfied.', {
        details: { failures },
      });
    }
    return true;
  }

  check(name, { subject, snapshot } = {}) {
    const version = subject?.version;
    if (name === 'file.content.received') {
      return outcome(Boolean(version?.quarantineKey && version?.sha256 && Number(version?.bytes) >= 0), 'File content has not been received.');
    }
    if (name === 'file.type.allowed') {
      return outcome(Boolean(version?.detectedMimeType && version?.metadata?.typeValidation?.allowed === true), 'File type validation is incomplete.');
    }
    if (name === 'file.integrity.verified') {
      return outcome(version?.metadata?.integrity?.verified === true, 'File integrity has not been verified.');
    }
    if (name === 'file.scan.passed') {
      return outcome(version?.scanStatus === 'PASS', 'File security scanning has not passed.');
    }
    if (name === 'file.classification.set') {
      return outcome(Boolean(version?.classification), 'File classification has not been set.');
    }
    if (name === 'file.internal-review.approved') {
      return outcome(review(snapshot, 'artifact-internal'), 'Internal artifact review has not been approved.');
    }
    if (name === 'file.classification.client-shareable') {
      try { this.classification.assertClientShareable(version?.classification); return outcome(true); }
      catch (error) { return outcome(false, error.message); }
    }
    if (name === 'file.client-grant.exists') {
      return outcome(Boolean(subject?.clientGrant), 'A client access grant is required.');
    }
    if (name === 'file.client-grant.for-actor') {
      return outcome(Boolean(subject?.actorGrant), 'The current actor has no active file grant.');
    }
    if (name === 'file.storage.promoted') {
      return outcome(Boolean(version?.storageKey && version?.promotedAt), 'File bytes are not in approved storage.');
    }
    if (name === 'file.acknowledgement.recorded') {
      return outcome(Boolean(subject?.acknowledgement), 'Client acknowledgement has not been recorded.');
    }
    if (name === 'file.successor.exists') {
      return outcome(Boolean(version?.successorVersionId), 'A successor file version is required.');
    }
    if (name === 'file.retention.allowed') {
      return outcome(Boolean(subject?.asset?.retentionUntil), 'A retention date must be recorded.');
    }
    if (name === 'file.delete.allowed') {
      return outcome(Boolean(subject?.asset?.retentionUntil) && new Date(subject.asset.retentionUntil).getTime() <= Date.now(), 'The retention period has not elapsed.');
    }
    return outcome(false, `Unknown file workflow requirement '${name}'.`);
  }
}

export default StudioArtifactRequirementEvaluator;
