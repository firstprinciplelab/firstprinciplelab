'use strict';

export default Object.freeze({
  enabled: true,
  strict: true,
  discovery: { discoverOnBoot: false },
  paths: {
    assets: 'app/Storage/Assets',
    collections: 'app/Storage/Collections',
    views: 'resources/views/storage',
    stories: 'resources/storage/stories',
    previews: 'storage/framework/storage/previews',
    manifest: 'storage/framework/storage/manifest.json',
    uploadSessions: 'storage/framework/storage/upload-sessions',
  },
  persistence: {
    uploadSessions: {
      driver: process.env.APP_ENV === 'production' ? 'rawmongo' : 'filesystem',
      collection: 'storage_upload_sessions',
    },
  },
  quarantine: { mount: 'quarantine', prefix: 'quarantine' },
  cli: {
    mutationsEnabled: false,
    liveEnabled: false,
    allowedOperations: [],
    allowedMounts: [],
    requireReason: true,
  },
  studio: { host: '127.0.0.1', port: 0, requireToken: true },
});
