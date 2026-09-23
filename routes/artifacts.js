'use strict';

import SecureStudioFileController from '#controllers/SecureStudioFileController.js';
import SecureClientFileController from '#controllers/SecureClientFileController.js';
import SecureFileDownloadController from '#controllers/SecureFileDownloadController.js';
import SecureStudioHandoffController from '#controllers/SecureStudioHandoffController.js';
import SecureFileOperationsController from '#controllers/SecureFileOperationsController.js';
import fileUploadMiddleware from '#app/Files/Http/fileMultipart.js';

export default function registerArtifactRoutes(Router) {
  Router.group({
    prefix: '/workspace/studio',
    name: 'workspace.studio.',
    meta: { authenticated: true, organizationScoped: true, domain: 'studio-files' },
  }, (router) => {
    /* Operational routes must precede parameterized artifact routes. */
    router.get('/file-operations', [SecureFileOperationsController, 'index'])
      .name('files.operations');
    router.get('/file-operations/health', [SecureFileOperationsController, 'health'])
      .name('files.operations.health');
    router.get('/file-operations/dead-letters', [SecureFileOperationsController, 'deadLetters'])
      .name('files.operations.dead-letters');
    router.get('/file-operations/dead-letters/:record', [SecureFileOperationsController, 'deadLetter'])
      .name('files.operations.dead-letter');
    router.post('/file-operations/dead-letters/:record/replay', [SecureFileOperationsController, 'replay'])
      .name('files.operations.dead-letter.replay').meta({ csrf: true, recentAuthentication: true });
    router.get('/file-operations/reconciliation', [SecureFileOperationsController, 'reconciliation'])
      .name('files.operations.reconciliation');
    router.post('/file-operations/reconciliation/quarantine-cleanup', [SecureFileOperationsController, 'cleanupQuarantine'])
      .name('files.operations.quarantine-cleanup').meta({ csrf: true, recentAuthentication: true });

    router.get(
      '/engagements/:engagement/files',
      [SecureStudioFileController, 'index'],
    ).name('files.index');

    router.get(
      '/engagements/:engagement/files/new',
      [SecureStudioFileController, 'create'],
    ).name('files.create');

    router.post(
      '/engagements/:engagement/files/intents',
      [SecureStudioFileController, 'createIntent'],
    ).name('files.intents.create').meta({ csrf: true });

    router.post(
      '/artifacts/:asset/content',
      fileUploadMiddleware,
      [SecureStudioFileController, 'upload'],
    ).name('files.content.upload').meta({ csrf: false, multipart: true });

    router.get(
      '/artifacts/:asset',
      [SecureStudioFileController, 'show'],
    ).name('files.show');

    router.post(
      '/artifacts/:asset/transitions/:transition',
      [SecureStudioFileController, 'transition'],
    ).name('files.transition').meta({ csrf: true });

    router.post(
      '/artifacts/:asset/download-intents',
      [SecureStudioFileController, 'downloadIntent'],
    ).name('files.download-intent').meta({ csrf: true });

    router.get(
      '/file-downloads/:intent',
      [SecureFileDownloadController, 'download'],
    ).name('files.download').meta({ sensitive: true, cache: false });

    router.get(
      '/engagements/:engagement/handoffs',
      [SecureStudioHandoffController, 'index'],
    ).name('handoffs.index');

    router.post(
      '/engagements/:engagement/handoffs',
      [SecureStudioHandoffController, 'request'],
    ).name('handoffs.request').meta({ csrf: true });
  });

  Router.group({
    prefix: '/portal',
    name: 'client-portal.',
    meta: {
      authenticated: true,
      organizationScoped: true,
      clientIsolated: true,
      domain: 'client-files',
    },
  }, (router) => {
    router.get(
      '/engagements/:engagement/files',
      [SecureClientFileController, 'index'],
    ).name('files.index');

    router.get(
      '/engagements/:engagement/artifacts/:asset',
      [SecureClientFileController, 'show'],
    ).name('files.show');

    router.post(
      '/engagements/:engagement/artifacts/:asset/download-intents',
      [SecureClientFileController, 'downloadIntent'],
    ).name('files.download-intent').meta({ csrf: true });

    router.post(
      '/engagements/:engagement/artifacts/:asset/acknowledgements',
      [SecureClientFileController, 'acknowledge'],
    ).name('files.acknowledge').meta({ csrf: true });

    router.get(
      '/file-downloads/:intent',
      [SecureFileDownloadController, 'download'],
    ).name('files.download').meta({ sensitive: true, cache: false });
  });

  return Router;
}
