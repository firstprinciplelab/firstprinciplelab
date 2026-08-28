'use strict';

import { deepFreeze } from '../Support/canonical.js';

export const INSTITUTIONAL_PERMISSIONS = deepFreeze([
  'workspace.access',
  'workspace.security.read',
  'workspace.sessions.revoke',
  'workflow.instance.read',
  'workflow.audit.read',
  'workflow.transition.execute',
  'workflow.task.assign',
  'workflow.definition.read',
  'workflow.definition.activate',
  'publication.submit',
  'publication.review.initial',
  'publication.review.technical',
  'publication.review.evidence',
  'publication.review.confidentiality',
  'publication.review.editorial',
  'publication.approve',
  'publication.publish',
  'governance.exception.issue',
  'identity.owner.manage',
]);

export const INSTITUTIONAL_ROLES = deepFreeze({
  OWNER: 'institution.owner',
  WORKFLOW_ADMINISTRATOR: 'workflow.administrator',
  AUTHOR: 'publication.author',
  INITIAL_REVIEWER: 'publication.initial-reviewer',
  TECHNICAL_REVIEWER: 'publication.technical-reviewer',
  EVIDENCE_REVIEWER: 'publication.evidence-reviewer',
  CONFIDENTIALITY_REVIEWER: 'publication.confidentiality-reviewer',
  EDITOR: 'publication.editor',
  APPROVER: 'publication.approver',
  PUBLISHER: 'publication.publisher',
});

const all = [...INSTITUTIONAL_PERMISSIONS];
export const ROLE_PERMISSION_GRANTS = deepFreeze({
  [INSTITUTIONAL_ROLES.OWNER]: all,
  [INSTITUTIONAL_ROLES.WORKFLOW_ADMINISTRATOR]: [
    'workspace.access', 'workflow.instance.read', 'workflow.audit.read',
    'workflow.transition.execute', 'workflow.task.assign',
    'workflow.definition.read', 'workflow.definition.activate',
  ],
  [INSTITUTIONAL_ROLES.AUTHOR]: ['workspace.access', 'workflow.instance.read', 'publication.submit'],
  [INSTITUTIONAL_ROLES.INITIAL_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.initial'],
  [INSTITUTIONAL_ROLES.TECHNICAL_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.technical'],
  [INSTITUTIONAL_ROLES.EVIDENCE_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.evidence'],
  [INSTITUTIONAL_ROLES.CONFIDENTIALITY_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.confidentiality'],
  [INSTITUTIONAL_ROLES.EDITOR]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.editorial'],
  [INSTITUTIONAL_ROLES.APPROVER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.approve'],
  [INSTITUTIONAL_ROLES.PUBLISHER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.publish'],
});

export const OWNER_INITIAL_ROLES = deepFreeze(Object.values(INSTITUTIONAL_ROLES));

export function permissionsForRoles(roles = []) {
  return [...new Set(roles.flatMap((role) => ROLE_PERMISSION_GRANTS[role] || []))].sort();
}
