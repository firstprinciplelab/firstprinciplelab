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

  'client.portal.access',
  'client.engagement.read',
  'client.milestones.read',
  'client.deliverables.read',
  'client.files.read',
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
  ],
  'studio.architect': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.engagement.transition',
    'studio.discovery.manage', 'studio.requirements.manage', 'studio.architecture.manage',
    'studio.risk.review', 'studio.audit.read',
  ],
  'studio.engineer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.engineering.manage',
    'studio.delivery.manage',
  ],
  'studio.quality-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.quality.review',
    'studio.audit.read',
  ],
  'studio.risk-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.risk.review',
    'studio.audit.read',
  ],
  'studio.sanitization-reviewer': [
    'studio.workspace.access', 'studio.engagement.read', 'studio.sanitization.review',
    'studio.audit.read',
  ],
  'client.owner': STUDIO_PERMISSIONS.filter((permission) => permission.startsWith('client.')),
  'client.reviewer': [
    'client.portal.access', 'client.engagement.read', 'client.milestones.read',
    'client.deliverables.read', 'client.files.read', 'client.messages.create',
    'client.reviews.create', 'client.approvals.create', 'client.support.create',
  ],
  'client.member': [
    'client.portal.access', 'client.engagement.read', 'client.milestones.read',
    'client.deliverables.read', 'client.files.read', 'client.messages.create',
    'client.support.create',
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
