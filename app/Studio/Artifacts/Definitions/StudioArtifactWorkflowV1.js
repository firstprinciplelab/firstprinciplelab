'use strict';

import WorkflowDefinition from '#app/Workflow/Contracts/WorkflowDefinition.js';

const states = {
  UPLOAD_INTENT: { label: 'Upload intent', publicStatus: null, tone: 'neutral' },
  CONTENT_RECEIVED: { label: 'Content received', publicStatus: null, tone: 'info' },
  TYPE_VALIDATION: { label: 'Type validated', publicStatus: null, tone: 'info' },
  INTEGRITY_VERIFICATION: { label: 'Integrity verified', publicStatus: null, tone: 'info' },
  SECURITY_SCAN: { label: 'Security scan passed', publicStatus: null, tone: 'info' },
  CLASSIFICATION: { label: 'Classified', publicStatus: null, tone: 'info' },
  INTERNAL_REVIEW: { label: 'Internal review', publicStatus: null, tone: 'warning' },
  CLIENT_SHARE_APPROVAL: { label: 'Client share approval', publicStatus: null, tone: 'warning' },
  CLIENT_AVAILABLE: { label: 'Available to client', publicStatus: 'Available', tone: 'success' },
  CLIENT_ACKNOWLEDGED: { label: 'Client acknowledged', publicStatus: 'Acknowledged', tone: 'success' },
  REVISION_REQUIRED: { label: 'Revision required', publicStatus: 'Revision requested', tone: 'warning' },
  REVISED: { label: 'Revised', publicStatus: 'Superseded by revision', tone: 'neutral', terminal: true },
  REJECTED: { label: 'Rejected', publicStatus: null, tone: 'danger', terminal: true },
  REVOKED: { label: 'Revoked', publicStatus: 'Unavailable', tone: 'danger' },
  RETAINED: { label: 'Retained', publicStatus: null, tone: 'neutral' },
  DELETED: { label: 'Deleted', publicStatus: null, tone: 'danger', terminal: true },
};

const transitions = {
  receive_content: {
    from: ['UPLOAD_INTENT'], to: 'CONTENT_RECEIVED',
    roles: ['file.system'], permission: 'studio.files.process',
    requirements: ['file.content.received'],
  },
  validate_type: {
    from: ['CONTENT_RECEIVED'], to: 'TYPE_VALIDATION',
    roles: ['file.system'], permission: 'studio.files.process',
    requirements: ['file.type.allowed'],
  },
  verify_integrity: {
    from: ['TYPE_VALIDATION'], to: 'INTEGRITY_VERIFICATION',
    roles: ['file.system'], permission: 'studio.files.process',
    requirements: ['file.integrity.verified'],
  },
  complete_security_scan: {
    from: ['INTEGRITY_VERIFICATION'], to: 'SECURITY_SCAN',
    roles: ['file.system'], permission: 'studio.files.process',
    requirements: ['file.scan.passed'],
  },
  classify: {
    from: ['SECURITY_SCAN'], to: 'CLASSIFICATION',
    roles: ['file.system'], permission: 'studio.files.process',
    requirements: ['file.classification.set'],
  },
  submit_internal_review: {
    from: ['CLASSIFICATION'], to: 'INTERNAL_REVIEW',
    roles: ['file.system', 'studio.artifact-operator'],
    permission: 'studio.artifacts.review.submit',
    task: { role: 'studio.artifact-reviewer', label: 'Review Studio artifact' },
  },
  approve_internal_review: {
    from: ['INTERNAL_REVIEW'], to: 'CLIENT_SHARE_APPROVAL',
    roles: ['studio.artifact-reviewer'], permission: 'studio.artifacts.review',
    effect: { review: 'artifact-internal' }, reasonRequired: true,
  },
  publish_to_client: {
    from: ['CLIENT_SHARE_APPROVAL'], to: 'CLIENT_AVAILABLE',
    roles: ['studio.artifact-governance'], permission: 'studio.artifacts.share',
    requirements: [
      'file.internal-review.approved', 'file.classification.client-shareable',
      'file.client-grant.exists', 'file.storage.promoted',
    ],
    effect: { approval: 'artifact-client-share', projection: true },
    task: { role: 'client.artifact-recipient', label: 'Acknowledge shared artifact' },
    reasonRequired: true,
  },
  acknowledge: {
    from: ['CLIENT_AVAILABLE'], to: 'CLIENT_ACKNOWLEDGED',
    roles: ['client.artifact-recipient', 'client.owner', 'client.reviewer', 'client.member'],
    permission: 'client.artifacts.acknowledge',
    requirements: ['file.client-grant.for-actor', 'file.acknowledgement.recorded'],
    effect: { decision: 'artifact-acknowledgement' },
  },
  request_revision: {
    from: ['INTERNAL_REVIEW', 'CLIENT_SHARE_APPROVAL', 'CLIENT_AVAILABLE'],
    to: 'REVISION_REQUIRED',
    roles: ['studio.artifact-reviewer', 'studio.artifact-governance', 'client.artifact-recipient'],
    permission: 'studio.artifacts.revision.request', reasonRequired: true,
  },
  register_revision: {
    from: ['REVISION_REQUIRED'], to: 'REVISED',
    roles: ['studio.artifact-operator'], permission: 'studio.artifacts.revise',
    requirements: ['file.successor.exists'], reasonRequired: true,
  },
  reject: {
    from: ['CONTENT_RECEIVED', 'TYPE_VALIDATION', 'INTEGRITY_VERIFICATION', 'SECURITY_SCAN', 'INTERNAL_REVIEW'],
    to: 'REJECTED',
    roles: ['file.system', 'studio.artifact-reviewer', 'studio.artifact-governance'],
    permission: 'studio.artifacts.reject', reasonRequired: true,
  },
  revoke: {
    from: ['CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED'], to: 'REVOKED',
    roles: ['studio.artifact-governance'], permission: 'studio.artifacts.revoke',
    effect: { decision: 'artifact-revocation' }, destructive: true, reasonRequired: true,
  },
  retain: {
    from: ['CLIENT_ACKNOWLEDGED', 'REVOKED', 'REJECTED'], to: 'RETAINED',
    roles: ['studio.artifact-governance'], permission: 'studio.artifacts.retain',
    requirements: ['file.retention.allowed'], reasonRequired: true,
  },
  delete: {
    from: ['RETAINED', 'REVOKED', 'REJECTED'], to: 'DELETED',
    roles: ['studio.artifact-governance'], permission: 'studio.artifacts.delete',
    requirements: ['file.delete.allowed'], destructive: true, reasonRequired: true,
  },
};

export const STUDIO_ARTIFACT_WORKFLOW_V1 = new WorkflowDefinition({
  id: 'studio-artifact',
  version: '1.0.0',
  domain: 'studio-artifacts',
  title: 'Studio Artifact, Deliverable, and Handoff Lifecycle',
  initialState: 'UPLOAD_INTENT',
  states,
  transitions,
  visibility: {
    PUBLIC: null,
    CLIENT: ['CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED'],
    STAFF: Object.keys(states),
  },
  metadata: { scope: 'studio-engagement', immutableVersions: true },
});

export default STUDIO_ARTIFACT_WORKFLOW_V1;
