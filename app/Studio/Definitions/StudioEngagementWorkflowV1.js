'use strict';

import { deepFreeze, sha256 } from '../Support/canonical.js';

const states = [
  'INQUIRY_RECEIVED', 'QUALIFICATION', 'DISCOVERY', 'REQUIREMENTS',
  'ARCHITECTURE', 'RISK_REVIEW', 'PROPOSAL', 'AGREEMENT',
  'ENGINEERING', 'QUALITY_VALIDATION', 'CLIENT_REVIEW', 'PRODUCTION_APPROVAL',
  'DELIVERY', 'SUPPORT', 'RETROSPECTIVE', 'SANITIZATION_REVIEW',
  'RESEARCH_INPUT', 'CLOSED', 'REJECTED', 'DEFERRED', 'REVISION_REQUIRED',
  'CANCELLED',
];

const transitions = [
  { id: 'begin_qualification', from: ['INQUIRY_RECEIVED'], to: 'QUALIFICATION', permission: 'studio.engagement.transition' },
  { id: 'qualify', from: ['QUALIFICATION'], to: 'DISCOVERY', permission: 'studio.engagement.transition' },
  { id: 'reject', from: ['QUALIFICATION', 'PROPOSAL'], to: 'REJECTED', permission: 'studio.engagement.manage' },
  { id: 'defer', from: ['QUALIFICATION', 'PROPOSAL'], to: 'DEFERRED', permission: 'studio.engagement.manage' },
  { id: 'complete_discovery', from: ['DISCOVERY'], to: 'REQUIREMENTS', permission: 'studio.discovery.manage' },
  { id: 'approve_requirements', from: ['REQUIREMENTS'], to: 'ARCHITECTURE', permission: 'studio.requirements.manage' },
  { id: 'approve_architecture', from: ['ARCHITECTURE'], to: 'RISK_REVIEW', permission: 'studio.architecture.manage' },
  { id: 'approve_risk_review', from: ['RISK_REVIEW'], to: 'PROPOSAL', permission: 'studio.risk.review', reviewType: 'RISK' },
  { id: 'submit_proposal', from: ['PROPOSAL'], to: 'AGREEMENT', permission: 'studio.proposal.manage' },
  { id: 'accept_agreement', from: ['AGREEMENT'], to: 'ENGINEERING', permission: 'studio.agreement.manage', clientPermission: 'client.approvals.create' },
  { id: 'submit_for_quality', from: ['ENGINEERING'], to: 'QUALITY_VALIDATION', permission: 'studio.engineering.manage' },
  { id: 'approve_quality', from: ['QUALITY_VALIDATION'], to: 'CLIENT_REVIEW', permission: 'studio.quality.review', reviewType: 'QUALITY' },
  { id: 'client_approve', from: ['CLIENT_REVIEW'], to: 'PRODUCTION_APPROVAL', permission: 'client.approvals.create', actorSide: 'CLIENT' },
  { id: 'approve_production', from: ['PRODUCTION_APPROVAL'], to: 'DELIVERY', permission: 'studio.delivery.manage' },
  { id: 'begin_support', from: ['DELIVERY'], to: 'SUPPORT', permission: 'studio.support.manage' },
  { id: 'begin_retrospective', from: ['SUPPORT'], to: 'RETROSPECTIVE', permission: 'studio.engagement.manage' },
  { id: 'begin_sanitization_review', from: ['RETROSPECTIVE'], to: 'SANITIZATION_REVIEW', permission: 'studio.sanitization.review' },
  { id: 'create_research_input', from: ['SANITIZATION_REVIEW'], to: 'RESEARCH_INPUT', permission: 'studio.sanitization.review' },
  { id: 'close', from: ['SANITIZATION_REVIEW', 'RESEARCH_INPUT', 'REJECTED', 'DEFERRED'], to: 'CLOSED', permission: 'studio.engagement.manage' },
  { id: 'request_revision', from: ['REQUIREMENTS', 'ARCHITECTURE', 'RISK_REVIEW', 'PROPOSAL', 'QUALITY_VALIDATION', 'CLIENT_REVIEW'], to: 'REVISION_REQUIRED', permission: 'studio.engagement.manage' },
  { id: 'resume_discovery', from: ['REVISION_REQUIRED'], to: 'DISCOVERY', permission: 'studio.engagement.manage' },
  { id: 'cancel', from: states.filter((state) => !['CLOSED', 'CANCELLED'].includes(state)), to: 'CANCELLED', permission: 'studio.engagement.manage' },
];

const definition = {
  id: 'studio-engagement',
  version: '1.0.0',
  subjectType: 'studio-engagement',
  initialState: 'INQUIRY_RECEIVED',
  states,
  terminalStates: ['CLOSED', 'CANCELLED'],
  transitions,
};

export const STUDIO_ENGAGEMENT_WORKFLOW_V1 = deepFreeze({
  ...definition,
  fingerprint: sha256(definition),
});

export default STUDIO_ENGAGEMENT_WORKFLOW_V1;
