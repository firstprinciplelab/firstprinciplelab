'use strict';

import { Router } from '#Router';
import StudioEngagementAdminController from '#controllers/StudioEngagementAdminController.js';
import SecureStudioWorkspaceController from '#controllers/SecureStudioWorkspaceController.js';
import SecureStudioWorkflowController from '#controllers/SecureStudioWorkflowController.js';
import SecureClientPortalController from '#controllers/SecureClientPortalController.js';
import SecureClientPortalMutationController from '#controllers/SecureClientPortalMutationController.js';
import registerArtifactRoutes from './artifacts.js';

// Register specialized file routes before generic engagement section routes.
registerArtifactRoutes(Router);

Router.group({
  prefix: '/workspace/studio',
  name: 'workspace.studio.',
  meta: { authenticated: true, organizationScoped: true, domain: 'studio' },
}, (router) => {
  router.get('/', [SecureStudioWorkspaceController, 'index']).name('index');
  router.get('/work-queue', [SecureStudioWorkspaceController, 'workQueue']).name('work-queue');
  router.post('/engagements', [StudioEngagementAdminController, 'create'])
    .name('engagements.create')
    .meta({ csrf: true });
  router.get('/engagements/:engagement', [SecureStudioWorkspaceController, 'show'])
    .name('engagements.show');
  router.get('/engagements/:engagement/:section', [SecureStudioWorkspaceController, 'section'])
    .name('engagements.section');
  router.post(
    '/engagements/:engagement/transitions/:transition',
    [SecureStudioWorkflowController, 'transition'],
  ).name('engagements.transition').meta({ csrf: true });
});

Router.group({
  prefix: '/portal',
  name: 'client-portal.',
  meta: {
    authenticated: true,
    organizationScoped: true,
    clientIsolated: true,
    domain: 'client-portal',
  },
}, (router) => {
  router.get('/', [SecureClientPortalController, 'index']).name('index');
  router.get('/engagements/:engagement', [SecureClientPortalController, 'show'])
    .name('engagements.show');
  router.get('/engagements/:engagement/:section', [SecureClientPortalController, 'section'])
    .name('engagements.section');
  router.post(
    '/engagements/:engagement/actions/:action',
    [SecureClientPortalMutationController, 'create'],
  ).name('engagements.action').meta({ csrf: true });
});

export default true;
