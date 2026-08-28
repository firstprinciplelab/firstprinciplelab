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
  'research.workspace.access',
  'research.project.read',
  'research.project.transition',
  'research.project.archive',
  'research.question.triage',
  'research.evidence.record',
  'research.analysis.record',
  'research.finding.propose',
  'research.review.methodology',
  'research.review.evidence',
  'research.review.technical',
  'research.review.confidentiality',
  'research.finding.verify',
  'research.finding.classify',
  'research.finding.technology_input',
  'research.finding.publication_input',
  'research.finding.supersede',
  'research.audit.read',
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
  RESEARCH_OWNER: 'research.owner',
  RESEARCHER: 'research.researcher',
  RESEARCH_TRIAGE_REVIEWER: 'research.triage-reviewer',
  RESEARCH_METHODOLOGY_REVIEWER: 'research.methodology-reviewer',
  RESEARCH_EVIDENCE_REVIEWER: 'research.evidence-reviewer',
  RESEARCH_TECHNICAL_REVIEWER: 'research.technical-reviewer',
  RESEARCH_CONFIDENTIALITY_REVIEWER: 'research.confidentiality-reviewer',
  RESEARCH_VERIFIER: 'research.verifier',
  RESEARCH_GOVERNANCE: 'research.governance',
});

const all = [...INSTITUTIONAL_PERMISSIONS];
const commonResearchRead = ['workspace.access', 'research.workspace.access', 'research.project.read', 'workflow.instance.read'];
export const ROLE_PERMISSION_GRANTS = deepFreeze({
  [INSTITUTIONAL_ROLES.OWNER]: all,
  [INSTITUTIONAL_ROLES.WORKFLOW_ADMINISTRATOR]: [
    'workspace.access', 'workflow.instance.read', 'workflow.audit.read',
    'workflow.transition.execute', 'workflow.task.assign',
    'workflow.definition.read', 'workflow.definition.activate',
    'research.workspace.access', 'research.project.read', 'research.audit.read',
  ],
  [INSTITUTIONAL_ROLES.AUTHOR]: ['workspace.access', 'workflow.instance.read', 'publication.submit'],
  [INSTITUTIONAL_ROLES.INITIAL_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.initial'],
  [INSTITUTIONAL_ROLES.TECHNICAL_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.technical'],
  [INSTITUTIONAL_ROLES.EVIDENCE_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.evidence'],
  [INSTITUTIONAL_ROLES.CONFIDENTIALITY_REVIEWER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.confidentiality'],
  [INSTITUTIONAL_ROLES.EDITOR]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.review.editorial'],
  [INSTITUTIONAL_ROLES.APPROVER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.approve'],
  [INSTITUTIONAL_ROLES.PUBLISHER]: ['workspace.access', 'workflow.instance.read', 'workflow.transition.execute', 'publication.publish'],
  [INSTITUTIONAL_ROLES.RESEARCH_OWNER]: [...commonResearchRead, 'workflow.transition.execute', 'research.project.transition', 'research.project.archive', 'research.question.triage', 'research.finding.supersede', 'research.audit.read'],
  [INSTITUTIONAL_ROLES.RESEARCHER]: [...commonResearchRead, 'workflow.transition.execute', 'research.project.transition', 'research.evidence.record', 'research.analysis.record', 'research.finding.propose'],
  [INSTITUTIONAL_ROLES.RESEARCH_TRIAGE_REVIEWER]: [...commonResearchRead, 'workflow.transition.execute', 'research.question.triage'],
  [INSTITUTIONAL_ROLES.RESEARCH_METHODOLOGY_REVIEWER]: [...commonResearchRead, 'workflow.transition.execute', 'research.review.methodology'],
  [INSTITUTIONAL_ROLES.RESEARCH_EVIDENCE_REVIEWER]: [...commonResearchRead, 'workflow.transition.execute', 'research.review.evidence'],
  [INSTITUTIONAL_ROLES.RESEARCH_TECHNICAL_REVIEWER]: [...commonResearchRead, 'workflow.transition.execute', 'research.review.technical'],
  [INSTITUTIONAL_ROLES.RESEARCH_CONFIDENTIALITY_REVIEWER]: [...commonResearchRead, 'workflow.transition.execute', 'research.review.confidentiality'],
  [INSTITUTIONAL_ROLES.RESEARCH_VERIFIER]: [...commonResearchRead, 'workflow.transition.execute', 'research.finding.verify', 'research.finding.classify'],
  [INSTITUTIONAL_ROLES.RESEARCH_GOVERNANCE]: [...commonResearchRead, 'workflow.transition.execute', 'research.finding.technology_input', 'research.finding.publication_input', 'research.finding.supersede', 'research.audit.read'],
});

export const OWNER_INITIAL_ROLES = deepFreeze(Object.values(INSTITUTIONAL_ROLES));

export function permissionsForRoles(roles = []) {
  return [...new Set(roles.flatMap((role) => ROLE_PERMISSION_GRANTS[role] || []))].sort();
}
