'use strict';

import { createReactiveRuntime } from '#runtime';
import { AssetManifest } from '#assets';
import { ReactiveSecurityPolicy } from '#security';

const buildId = document.documentElement.dataset.buildId || 'development';

const security = new ReactiveSecurityPolicy({
  profile: 'strict',
  imports: {
    buildId,
    sameOrigin: true,
    allowedPrefixes: ['/assets/js/'],
  },
  urls: {
    allowedOrigins: [location.origin],
    allowRelative: true,
  },
});

const manifest = new AssetManifest([
  {
    id: 'project-report-style',
    type: 'style',
    url: '/assets/css/pages/project-report.css',
    scope: 'page',
    preload: true,
    unload: 'when-unused',
  },
  {
    id: 'project-report-controller',
    type: 'module',
    url: '/assets/js/pages/project-report.js',
    dependencies: ['project-report-style'],
    scope: 'page',
    preload: true,
    unload: 'when-unused',
  },
], {
  id: 'rawnode-rmvc',
  buildId,
  base: document.baseURI,
});

const runtime = createReactiveRuntime({
  profile: 'production',
  buildId,
  security,
  assets: { manifest },
});

await runtime.boot();

let activeOwner = 'application';

export async function activateProjectReport(signal) {
  const owner = `page:project-report:${crypto.randomUUID()}`;
  const transaction = runtime.assets.begin({
    owner,
    previousOwner: activeOwner,
    signal,
  });

  transaction.plan(['project-report-controller']);

  try {
    await transaction.preload();
    await transaction.acquire();
    await transaction.commit({
      releasePrevious: true,
      head: {
        title: 'Project report — RawNode RMVC',
        description: 'Enterprise project reporting.',
      },
    });
    activeOwner = owner;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
