'use strict';

// First Principle Lab Studio and Client Portal routes.
import './studio.js';

// routes/web.js

import { Router } from '#Router';
import PublicSiteController from '#controllers/PublicSiteController.js';
import ResearchController from '#controllers/ResearchController.js';
import PublicationController from '#controllers/PublicationController.js';
import KnowledgeRecordController from '#controllers/KnowledgeRecordController.js';
import RawNodeController from '#controllers/RawNodeController.js';
import RawNodeRecordController from '#controllers/RawNodeRecordController.js';
import WorkspaceController from '#controllers/WorkspaceController.js';
import PublicationWorkflowController from '#controllers/PublicationWorkflowController.js';

import IdentityController from '#controllers/IdentityController.js';
import SecureWorkspaceController from '#controllers/SecureWorkspaceController.js';
import SecurePublicationWorkflowController from '#controllers/SecurePublicationWorkflowController.js';
import WorkspaceSecurityController from '#controllers/WorkspaceSecurityController.js';
import GovernanceExceptionController from '#controllers/GovernanceExceptionController.js';
import SecureResearchWorkspaceController from '#controllers/SecureResearchWorkspaceController.js';
import SecureResearchWorkflowController from '#controllers/SecureResearchWorkflowController.js';
import SecureRawNodeMaintainerWorkspaceController from '#controllers/SecureRawNodeMaintainerWorkspaceController.js';
import SecureRawNodeReleaseWorkflowController from '#controllers/SecureRawNodeReleaseWorkflowController.js';
import SecureNotificationCenterController from '#controllers/SecureNotificationCenterController.js';
import SecureNotificationOperationsController from '#controllers/SecureNotificationOperationsController.js';
import InvitationAcceptanceController from '#controllers/InvitationAcceptanceController.js';
import SecureInvitationAdminController from '#controllers/SecureInvitationAdminController.js';
import SecureSecurityFactorController from '#controllers/SecureSecurityFactorController.js';
import StepUpController from '#controllers/StepUpController.js';
import SecureReviewGovernanceController from '#controllers/SecureReviewGovernanceController.js';
import GovernedPublicationWorkflowController from '#controllers/GovernedPublicationWorkflowController.js';
import GovernedResearchWorkflowController from '#controllers/GovernedResearchWorkflowController.js';
import GovernedRawNodeReleaseWorkflowController from '#controllers/GovernedRawNodeReleaseWorkflowController.js';
/* -------------------------------------------------------------------------- */
/*  First Principle Lab public institutional surface                          */
/* -------------------------------------------------------------------------- */

Router.get('/', [PublicSiteController, 'home'])
  .name('home')
  .withoutSession()
  .meta({ public: true, section: 'home' });

Router.get('/research', [ResearchController, 'index'])
  .name('research.index')
  .withoutSession()
  .meta({ public: true, section: 'research' });

Router.get('/technologies', [PublicSiteController, 'technologies'])
  .name('technologies.index')
  .withoutSession()
  .meta({ public: true, section: 'technologies' });

Router.get('/publications', [PublicationController, 'index'])
  .name('publications.index')
  .withoutSession()
  .meta({ public: true, section: 'publications' });

Router.get('/academy', [PublicSiteController, 'academy'])
  .name('academy.index')
  .withoutSession()
  .meta({ public: true, section: 'academy' });

Router.get('/community', [PublicSiteController, 'community'])
  .name('community.index')
  .withoutSession()
  .meta({ public: true, section: 'community' });

Router.get('/studio', [PublicSiteController, 'studio'])
  .name('studio.index')
  .withoutSession()
  .meta({ public: true, section: 'studio' });

/* -------------------------------------------------------------------------- */
/*  Research, evidence, publication, artifact, and revision records            */
/* -------------------------------------------------------------------------- */

Router.group({
  prefix: '/research',
  name: 'research.',
  meta: { public: true, section: 'research', knowledgeCore: true },
}, (router) => {
  router.get('/projects', [ResearchController, 'projects'])
    .name('projects.index')
    .withoutSession()
    .meta({ recordType: 'research-project' });

  router.get('/projects/:record/:slug', [KnowledgeRecordController, 'project'])
    .name('projects.show')
    .withoutSession()
    .meta({ recordType: 'research-project', canonical: true });

  router.get('/projects/:record', [KnowledgeRecordController, 'project'])
    .name('projects.resolve')
    .withoutSession()
    .meta({ recordType: 'research-project', canonical: false });

  router.get('/questions/:record', [KnowledgeRecordController, 'question'])
    .name('questions.show')
    .withoutSession()
    .meta({ recordType: 'research-question' });

  router.get('/investigations/:record', [KnowledgeRecordController, 'investigation'])
    .name('investigations.show')
    .withoutSession()
    .meta({ recordType: 'investigation' });

  router.get('/evidence/:record', [KnowledgeRecordController, 'evidence'])
    .name('evidence.show')
    .withoutSession()
    .meta({ recordType: 'evidence' });

  router.get('/findings/:record', [KnowledgeRecordController, 'finding'])
    .name('findings.show')
    .withoutSession()
    .meta({ recordType: 'finding' });

  router.get('/production-validation/:record', [KnowledgeRecordController, 'productionValidation'])
    .name('production-validation.show')
    .withoutSession()
    .meta({ recordType: 'production-validation' });

  router.get('/revisions/:revision', [KnowledgeRecordController, 'researchRevision'])
    .name('revisions.show')
    .withoutSession()
    .meta({ recordType: 'revision' });
});

Router.get('/publications/revisions/:revision', [KnowledgeRecordController, 'publicationRevision'])
  .name('publications.revisions.show')
  .withoutSession()
  .meta({ public: true, section: 'publications', knowledgeCore: true, recordType: 'revision' });

Router.get('/publications/:record', [KnowledgeRecordController, 'publication'])
  .name('publications.show')
  .withoutSession()
  .meta({ public: true, section: 'publications', knowledgeCore: true, recordType: 'publication' });

Router.get('/artifacts/:record', [KnowledgeRecordController, 'artifact'])
  .name('artifacts.show')
  .withoutSession()
  .meta({ public: true, section: 'research', knowledgeCore: true, recordType: 'artifact' });

/* -------------------------------------------------------------------------- */
/*  RawNode flagship technology experience                                    */
/* -------------------------------------------------------------------------- */

Router.get('/technologies/rawnode', [RawNodeController, 'overview'])
  .name('technologies.rawnode')
  .withoutSession()
  .meta({
    public: true,
    section: 'technologies',
    technology: 'rawnode',
    technologyPage: 'overview',
  });

Router.group({
  prefix: '/technologies/rawnode',
  name: 'technologies.rawnode.',
  meta: {
    public: true,
    section: 'technologies',
    technology: 'rawnode',
  },
}, (router) => {
  router.get('/architecture', [RawNodeController, 'architecture'])
    .name('architecture')
    .withoutSession()
    .meta({ technologyPage: 'architecture' });

  router.get('/primitives', [RawNodeController, 'primitives'])
    .name('primitives')
    .withoutSession()
    .meta({ technologyPage: 'primitives', recordType: 'primitive' });

  router.get('/primitives/:primitive', [RawNodeRecordController, 'primitive'])
    .name('primitives.show')
    .withoutSession()
    .meta({ technologyPage: 'primitive-record', recordType: 'primitive' });

  router.get('/capabilities', [RawNodeController, 'capabilities'])
    .name('capabilities')
    .withoutSession()
    .meta({ technologyPage: 'capabilities' });

  router.get('/maturity', [RawNodeController, 'maturity'])
    .name('maturity')
    .withoutSession()
    .meta({ technologyPage: 'maturity' });

  router.get('/releases', [RawNodeController, 'releases'])
    .name('releases')
    .withoutSession()
    .meta({ technologyPage: 'releases', recordType: 'release' });

  router.get('/releases/:version', [RawNodeRecordController, 'release'])
    .name('releases.show')
    .withoutSession()
    .meta({ technologyPage: 'release-record', recordType: 'release' });

  router.get('/evidence', [RawNodeController, 'evidence'])
    .name('evidence')
    .withoutSession()
    .meta({ technologyPage: 'evidence' });

  router.get('/benchmarks', [RawNodeController, 'benchmarks'])
    .name('benchmarks')
    .withoutSession()
    .meta({ technologyPage: 'benchmarks', recordType: 'benchmark' });

  router.get('/benchmarks/:record', [RawNodeRecordController, 'benchmark'])
    .name('benchmarks.show')
    .withoutSession()
    .meta({ technologyPage: 'benchmark-record', recordType: 'benchmark' });

  router.get('/production-validation', [RawNodeController, 'productionValidation'])
    .name('production-validation')
    .withoutSession()
    .meta({ technologyPage: 'production-validation', recordType: 'production-validation' });

  router.get('/production-validation/:record', [RawNodeRecordController, 'productionValidation'])
    .name('production-validation.show')
    .withoutSession()
    .meta({ technologyPage: 'production-validation-record', recordType: 'production-validation' });

  router.get('/capability-gaps', [RawNodeController, 'capabilityGaps'])
    .name('capability-gaps')
    .withoutSession()
    .meta({ technologyPage: 'capability-gaps', recordType: 'capability-gap' });

  router.get('/capability-gaps/:record', [RawNodeRecordController, 'capabilityGap'])
    .name('capability-gaps.show')
    .withoutSession()
    .meta({ technologyPage: 'capability-gap-record', recordType: 'capability-gap' });

  router.get('/records', [RawNodeController, 'records'])
    .name('records')
    .withoutSession()
    .meta({ technologyPage: 'records' });

  router.get('/governance', [RawNodeController, 'governance'])
    .name('governance')
    .withoutSession()
    .meta({ technologyPage: 'governance', recordType: 'governance-decision' });

  router.get('/governance/:record', [RawNodeRecordController, 'governanceDecision'])
    .name('governance.show')
    .withoutSession()
    .meta({ technologyPage: 'governance-record', recordType: 'governance-decision' });

  router.get('/history', [RawNodeController, 'history'])
    .name('history')
    .withoutSession()
    .meta({ technologyPage: 'history', recordType: 'revision' });

  router.get('/revisions/:revision', [RawNodeRecordController, 'revision'])
    .name('revisions.show')
    .withoutSession()
    .meta({ technologyPage: 'revision-record', recordType: 'revision' });

  router.get('/security', [RawNodeController, 'security'])
    .name('security')
    .withoutSession()
    .meta({ technologyPage: 'security' });

  router.get('/known-limitations', [RawNodeController, 'knownLimitations'])
    .name('known-limitations')
    .withoutSession()
    .meta({ technologyPage: 'known-limitations' });
});


/* -------------------------------------------------------------------------- */
/*  Authenticated publication workflow workspace                              */
/* -------------------------------------------------------------------------- */

Router.group({
  prefix: '/workspace',
  name: 'workspace.',
  meta: {
    workspace: true,
    authenticated: true,
    workflow: 'publication-approval',
  },
}, (router) => {
  router.get('/', [SecureWorkspaceController, 'index'])
    .name('index')
    .meta({ workspacePage: 'overview' });

  router.get('/work-queue', [SecureWorkspaceController, 'workQueue'])
    .name('work-queue')
    .meta({ workspacePage: 'work-queue' });

  router.get('/publications/:record', [SecureWorkspaceController, 'publication'])
    .name('publications.show')
    .meta({ workspacePage: 'publication', recordType: 'publication' });

  router.get('/publications/:record/:section', [SecureWorkspaceController, 'section'])
    .name('publications.section')
    .meta({ workspacePage: 'publication-section', recordType: 'publication' });

  router.post(
    '/workflows/:instance/transitions/:transition',
    [GovernedPublicationWorkflowController, 'transition'],
  )
    .name('workflows.transition')
    .meta({
      workspaceMutation: true,
      workflow: 'publication-approval',
      csrf: true,
      idempotent: true,
    });
});

/* -------------------------------------------------------------------------- */
/*  Authenticated research workflow workspace                                 */
/* -------------------------------------------------------------------------- */

Router.group({
  prefix: '/workspace/research',
  name: 'workspace.research.',
  meta: {
    workspace: true,
    authenticated: true,
    workflow: 'research-finding-verification',
  },
}, (router) => {
  router.get('/', [SecureResearchWorkspaceController, 'index'])
    .name('index')
    .meta({ workspacePage: 'research-overview', permission: 'research.workspace.access' });

  router.get('/work-queue', [SecureResearchWorkspaceController, 'workQueue'])
    .name('work-queue')
    .meta({ workspacePage: 'research-work-queue', permission: 'research.workspace.access' });

  router.get('/projects/:record', [SecureResearchWorkspaceController, 'project'])
    .name('projects.show')
    .meta({ workspacePage: 'research-project', recordType: 'research-project' });

  router.get('/projects/:record/:section', [SecureResearchWorkspaceController, 'section'])
    .name('projects.section')
    .meta({ workspacePage: 'research-project-section', recordType: 'research-project' });

  router.post(
    '/workflows/:instance/transitions/:transition',
    [GovernedResearchWorkflowController, 'transition'],
  )
    .name('workflows.transition')
    .meta({
      workspaceMutation: true,
      workflow: 'research-finding-verification',
      csrf: true,
      idempotent: true,
      permission: 'research.project.transition',
    });
});

/* -------------------------------------------------------------------------- */
/*  Authenticated RawNode release and evidence workspace                       */
/* -------------------------------------------------------------------------- */

Router.group({
  prefix: '/workspace/rawnode',
  name: 'workspace.rawnode.',
  meta: {
    workspace: true,
    authenticated: true,
    workflow: 'rawnode-release-evidence-approval',
  },
}, (router) => {
  router.get('/', [SecureRawNodeMaintainerWorkspaceController, 'index'])
    .name('index')
    .meta({ workspacePage: 'rawnode-overview', permission: 'technology.workspace.access' });

  router.get('/work-queue', [SecureRawNodeMaintainerWorkspaceController, 'workQueue'])
    .name('work-queue')
    .meta({ workspacePage: 'rawnode-work-queue', permission: 'technology.workspace.access' });

  router.get('/releases/:record', [SecureRawNodeMaintainerWorkspaceController, 'release'])
    .name('releases.show')
    .meta({ workspacePage: 'rawnode-release', recordType: 'release' });

  router.get('/releases/:record/:section', [SecureRawNodeMaintainerWorkspaceController, 'section'])
    .name('releases.section')
    .meta({ workspacePage: 'rawnode-release-section', recordType: 'release' });

  router.post(
    '/workflows/:instance/transitions/:transition',
    [GovernedRawNodeReleaseWorkflowController, 'transition'],
  )
    .name('workflows.transition')
    .meta({
      workspaceMutation: true,
      workflow: 'rawnode-release-evidence-approval',
      csrf: true,
      idempotent: true,
      permission: 'technology.release.transition',
    });
});

/* -------------------------------------------------------------------------- */
/*  Temporary portfolio link-integrity bridges                                */
/* -------------------------------------------------------------------------- */

Router.get('/technologies/rawrust', [PublicSiteController, 'rawrust'])
  .name('technologies.rawrust')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

Router.get('/technologies/rawpress', [PublicSiteController, 'rawpress'])
  .name('technologies.rawpress')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

/* -------------------------------------------------------------------------- */
/*  Institutional identity, access, and account security                       */
/* -------------------------------------------------------------------------- */

Router.get('/sign-in', [IdentityController, 'showSignIn'])
  .name('auth.sign-in')
  .meta({ public: false, identity: 'guest' });

Router.post('/sign-in', [IdentityController, 'signIn'])
  .name('auth.authenticate')
  .meta({ public: false, identity: 'guest', mutation: true });

Router.post('/sign-out', [IdentityController, 'signOut'])
  .name('auth.sign-out')
  .meta({ public: false, identity: 'authenticated', mutation: true });

Router.get('/workspace/security', [WorkspaceSecurityController, 'index'])
  .name('workspace.security')
  .meta({ public: false, workspace: true, permission: 'workspace.security.read' });

Router.post('/workspace/security/sessions/:session/revoke', [WorkspaceSecurityController, 'revokeSession'])
  .name('workspace.security.sessions.revoke')
  .meta({ public: false, workspace: true, mutation: true, permission: 'workspace.sessions.revoke' });

Router.post('/workspace/governance-exceptions', [GovernanceExceptionController, 'issue'])
  .name('workspace.governance-exceptions.issue')
  .meta({ public: false, workspace: true, mutation: true, permission: 'governance.exception.issue' });


/* -------------------------------------------------------------------------- */
/*  Durable notification center                                                */
/* -------------------------------------------------------------------------- */

Router.get('/workspace/notifications', [SecureNotificationCenterController, 'index'])
  .name('workspace.notifications.index')
  .meta({ public: false, workspace: true, permission: 'notifications.read' });

Router.post('/workspace/notifications/read-all', [SecureNotificationCenterController, 'markAllRead'])
  .name('workspace.notifications.read-all')
  .meta({ public: false, workspace: true, mutation: true, csrf: true, permission: 'notifications.mark-read' });

Router.post('/workspace/notifications/preferences', [SecureNotificationCenterController, 'preferences'])
  .name('workspace.notifications.preferences')
  .meta({ public: false, workspace: true, mutation: true, csrf: true, permission: 'notifications.preferences.manage' });

Router.get('/workspace/notifications/operations', [SecureNotificationOperationsController, 'index'])
  .name('workspace.notifications.operations')
  .meta({ public: false, workspace: true, permission: 'notifications.operations.read' });

Router.get('/workspace/notifications/operations/health', [SecureNotificationOperationsController, 'health'])
  .name('workspace.notifications.operations.health')
  .meta({ public: false, workspace: true, format: 'json', permission: 'notifications.worker.health' });

Router.post('/workspace/notifications/operations/retention', [SecureNotificationOperationsController, 'retention'])
  .name('workspace.notifications.operations.retention')
  .meta({ public: false, workspace: true, mutation: true, csrf: true, permission: 'notifications.outbox.maintain' });

Router.get('/workspace/notifications/dead-letters', [SecureNotificationOperationsController, 'deadLetters'])
  .name('workspace.notifications.dead-letters')
  .meta({ public: false, workspace: true, permission: 'notifications.dead-letter.read' });

Router.get('/workspace/notifications/dead-letters/:source/:record', [SecureNotificationOperationsController, 'deadLetter'])
  .name('workspace.notifications.dead-letter')
  .meta({ public: false, workspace: true, permission: 'notifications.dead-letter.read' });

Router.post('/workspace/notifications/dead-letters/:source/:record/replay', [SecureNotificationOperationsController, 'replay'])
  .name('workspace.notifications.dead-letter.replay')
  .meta({ public: false, workspace: true, mutation: true, csrf: true, recentAuth: true, permission: 'notifications.dead-letter.replay' });

Router.post('/workspace/notifications/:notification/read', [SecureNotificationCenterController, 'markRead'])
  .name('workspace.notifications.read')
  .meta({ public: false, workspace: true, mutation: true, csrf: true, permission: 'notifications.mark-read' });

Router.get('/favicon.ico', (_req, res) => res.status(204).send())
  .name('favicon')
  .withoutSession();





/* -------------------------------------------------------------------------- */
/*  Invitation-only onboarding and multi-actor governance                     */
/* -------------------------------------------------------------------------- */

Router.get('/invitations/:token', [InvitationAcceptanceController, 'show'])
  .name('invitations.show')
  .meta({ public: true, onboarding: true });
Router.post('/invitations/:token/accept', [InvitationAcceptanceController, 'accept'])
  .name('invitations.accept')
  .meta({ public: true, onboarding: true, mutation: true, csrf: true });

Router.get('/step-up', [StepUpController, 'show']).name('auth.step-up');
Router.post('/step-up/begin', [StepUpController, 'begin']).name('auth.step-up.begin').meta({ mutation: true, csrf: true });
Router.post('/step-up/verify', [StepUpController, 'verify']).name('auth.step-up.verify').meta({ mutation: true, csrf: true, recentAuth: true });

Router.get('/workspace/governance/invitations', [SecureInvitationAdminController, 'index'])
  .name('workspace.governance.invitations');
Router.post('/workspace/governance/invitations', [SecureInvitationAdminController, 'create'])
  .name('workspace.governance.invitations.create')
  .meta({ mutation: true, csrf: true, permission: 'identity.invitations.manage' });
Router.post('/workspace/governance/invitations/:invitation/revoke', [SecureInvitationAdminController, 'revoke'])
  .name('workspace.governance.invitations.revoke')
  .meta({ mutation: true, csrf: true, permission: 'identity.invitations.manage' });

Router.get('/workspace/governance/reviewers', [SecureReviewGovernanceController, 'index'])
  .name('workspace.governance.reviewers');
Router.post('/workspace/governance/reviewers/assign', [SecureReviewGovernanceController, 'assign'])
  .name('workspace.governance.reviewers.assign')
  .meta({ mutation: true, csrf: true, permission: 'review.assignments.manage' });
Router.post('/workspace/governance/reviewers/:assignment/revoke', [SecureReviewGovernanceController, 'revoke'])
  .name('workspace.governance.reviewers.revoke')
  .meta({ mutation: true, csrf: true, permission: 'review.assignments.manage' });
Router.post('/workspace/governance/conflicts', [SecureReviewGovernanceController, 'declare'])
  .name('workspace.governance.conflicts.declare')
  .meta({ mutation: true, csrf: true, permission: 'review.conflicts.declare' });
Router.post('/workspace/governance/members/:membership/offboard', [SecureReviewGovernanceController, 'offboard'])
  .name('workspace.governance.members.offboard')
  .meta({ mutation: true, csrf: true, recentAuth: true, permission: 'identity.members.offboard' });

Router.get('/workspace/security/factors', [SecureSecurityFactorController, 'index'])
  .name('workspace.security.factors');
Router.post('/workspace/security/factors/passkeys/options', [SecureSecurityFactorController, 'passkeyOptions'])
  .name('workspace.security.passkeys.options')
  .meta({ mutation: true, csrf: true, permission: 'identity.factors.manage' });
Router.post('/workspace/security/factors/passkeys', [SecureSecurityFactorController, 'passkeyRegister'])
  .name('workspace.security.passkeys.register')
  .meta({ mutation: true, csrf: true, permission: 'identity.factors.manage' });
Router.post('/workspace/security/factors/mfa', [SecureSecurityFactorController, 'mfaBegin'])
  .name('workspace.security.mfa.begin')
  .meta({ mutation: true, csrf: true, permission: 'identity.factors.manage' });
Router.post('/workspace/security/factors/mfa/verify', [SecureSecurityFactorController, 'mfaVerify'])
  .name('workspace.security.mfa.verify')
  .meta({ mutation: true, csrf: true, permission: 'identity.factors.manage' });

/* -------------------------------------------------------------------------- */
/*  Public HTML fallback                                                       */
/* -------------------------------------------------------------------------- */

Router.get('*', [PublicSiteController, 'notFound'])
  .name('public.not-found')
  .withoutSession()
  .meta({ public: true, fallback: true });

export default Router;
