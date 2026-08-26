'use strict';

export default Object.freeze({
  enabled: true,
  strict: true,
  definitions: ['app/Http/Live', 'app/Live'],
  stories: 'resources/live/stories',
  manifest: {
    enabled: true,
    required: true,
    verifyOnBoot: true,
    path: 'storage/framework/live/manifests/live-studio.json',
  },
  preview: {
    path: 'storage/framework/live/previews',
    timeoutMs: 10000,
    maxHtmlBytes: 2097152,
  },
  tree: { strictKeys: true, maxDepth: 32, maxChildren: 1000, maxNodes: 10000 },
  server: { host: '127.0.0.1', port: 0, requireToken: true },
  cli: { mutations: false, actions: false, requireReason: true },
});
