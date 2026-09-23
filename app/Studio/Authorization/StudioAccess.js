'use strict';

import { deepFreeze, uniqueStrings } from '../Support/canonical.js';

export const STUDIO_PERMISSIONS = deepFreeze([
  'studio.workspace.access',
  'studio.engagement.create',
  'studio.engagement.read',
  'studio.engagement.manage',
  'studio.engagement.transition',
  'studio.discovery.manage',
  'studio.requirements.manage',
  'studio.architecture.manage',
  'studio.risk.review',
  'studio.proposal.manage',
  'studio.agreement.manage',
  'studio.engineering.manage',
  'studio.quality.review',
  'studio.delivery.manage',
  'studio.support.manage',
  'studio.sanitization.review',
  'studio.audit.read',

  'studio.files.process',
  'studio.artifacts.read',
  'studio.artifacts.upload',
  'studio.artifacts.download',
  'studio.artifacts.transition',
  'studio.artifacts.review.submit',
  'studio.artifacts.review',
  'studio.artifacts.share',
  'studio.artifacts.revision.request',
  'studio.artifacts.revise',
  'studio.artifacts.reject',
  'studio.artifacts.revoke',
  'studio.artifacts.retain',
  'studio.artifacts.delete',
  'studio.handoffs.manage',
  'studio.files.operations.read',
  'studio.files.operations.manage',
  'studio.files.worker.health',
  'studio.files.dead-letter.replay',
  'studio.files.storage.reconcile',
  'studio.files.quarantine.manage',

  'client.portal.access',
  'client.engagement.read',
  'client.milestones.read',
  'client.deliverables.read',
  'client.files.read',
  'client.files.download',
  'client.files.acknowledge',
  'client.artifacts.read',
  'client.artifacts.download',
  'client.artifacts.acknowledge',
  'client.artifacts.revision.request',
  'client.messages.create',
  'client.reviews.create',
  'client.approvals.create',
  'client.support.create',
]);

export const STUDIO_ROLES = deepFreeze({
  'studio.director': STUDIO_PERMISSIONS.filter((permission) => permission.startsWith('studio.')),
  'studio.engagement-manager': [
    'studio.workspace.access', 'studio.engagement.create', 'studio.engagement.read',
    'studio.engagement.manage', 'studio.engagement.transition', 'studio.discovery.manage',
    'studio.requirements.manage', 'studio.proposal.manage', 'studio.agreement.manage',
    'studio.delivery.manage', 'studio.support.manage', 'studio.audit.read',
    'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.share', 'studio.handoffs.manage',
  ],
  'studio.architect': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.engagement.transition',
    'studio.discovery.manage', 'studio.requirements.manage', 'studio.architecture.manage',
    'studio.risk.review', 'studio.audit.read', 'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.review',
  ],
  'studio.engineer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.engineering.manage',
    'studio.delivery.manage', 'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.upload',
    'studio.artifacts.revision.request', 'studio.artifacts.revise',
  ],
  'studio.quality-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.quality.review',
    'studio.audit.read', 'studio.artifacts.read', 'studio.artifacts.review',
    'studio.artifacts.reject',
  ],
  'studio.risk-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.risk.review',
    'studio.audit.read', 'studio.artifacts.read', 'studio.artifacts.download',
  ],
  'studio.sanitization-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.sanitization.review',
    'studio.audit.read', 'studio.artifacts.read', 'studio.artifacts.download',
  ],
  'studio.artifact-operator': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.upload', 'studio.artifacts.review.submit',
    'studio.artifacts.revision.request', 'studio.artifacts.revise',
  ],
  'studio.artifact-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.review', 'studio.artifacts.revision.request',
    'studio.artifacts.reject',
  ],
  'studio.artifact-governance': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.artifacts.read', 'studio.artifacts.download', 'studio.artifacts.transition',
    'studio.artifacts.share', 'studio.artifacts.revision.request',
    'studio.artifacts.reject', 'studio.artifacts.revoke',
    'studio.artifacts.retain', 'studio.artifacts.delete', 'studio.handoffs.manage',
  ],
  'studio.file-operator': [
    'studio.workspace.access', 'studio.engagement.read',
    'studio.files.operations.read', 'studio.files.worker.health',
    'studio.files.storage.reconcile',
  ],
  'studio.file-governance': [
    'studio.workspace.access', 'studio.engagement.read',
    'studio.files.operations.read', 'studio.files.operations.manage',
    'studio.files.worker.health', 'studio.files.dead-letter.replay',
    'studio.files.storage.reconcile', 'studio.files.quarantine.manage',
  ],
  'client.owner': STUDIO_PERMISSIONS.filter((permission) => permission.startsWith('client.')),
  'client.reviewer': [
    'client.portal.access', 'client.engagement.read', 'client.milestones.read',
    'client.deliverables.read', 'client.files.read', 'client.files.download',
    'client.files.acknowledge', 'client.artifacts.read', 'client.artifacts.download', 'client.artifacts.acknowledge',
    'client.artifacts.revision.request',
    'client.messages.create', 'client.reviews.create', 'client.approvals.create',
    'client.support.create',
  ],
  'client.member': [
    'client.portal.access', 'client.engagement.read', 'client.milestones.read',
    'client.deliverables.read', 'client.files.read', 'client.files.download',
    'client.files.acknowledge', 'client.artifacts.read', 'client.artifacts.download', 'client.artifacts.acknowledge',
    'client.artifacts.revision.request',
    'client.messages.create', 'client.support.create',
  ],
  'client.artifact-recipient': [
    'client.portal.access', 'client.engagement.read', 'client.files.read',
    'client.files.download', 'client.files.acknowledge',
    'client.artifacts.read', 'client.artifacts.download', 'client.artifacts.acknowledge',
    'client.artifacts.revision.request',
  ],
  'client.support-contact': [
    'client.portal.access', 'client.engagement.read', 'client.messages.create',
    'client.support.create',
  ],
});

export function expandStudioPermissions(roles = [], explicit = []) {
  const values = [...explicit];
  for (const role of uniqueStrings(roles)) values.push(...(STUDIO_ROLES[role] || []));
  if (roles.includes('institution.owner')) values.push(...STUDIO_PERMISSIONS);
  return uniqueStrings(values);
}

export function isKnownStudioRole(role) {
  return Object.prototype.hasOwnProperty.call(STUDIO_ROLES, String(role || ''));
}
