import path from 'node:path';
export function mediaFilesystemConfig(root = process.cwd(), environment = process.env.APP_ENV || 'development') {
  const production = environment === 'production';
  return {
    enabled: true,
    default: 'public',
    compatibility: { profile: production ? 'production' : 'compat' },
    failFast: true,
    strictConfig: production,
    execution: { maxConcurrent: 16, maxQueued: 128, maxInFlightBytes: '64mb', maxQueuedBytes: '256mb', defaultTimeoutMs: 15_000, historyLimit: 128 },
    audit: { enabled: true, dir: path.join(root, 'storage/logs/rnfs'), fsync: production, overflow: production ? 'reject' : 'drop-oldest' },
    metrics: { enabled: true, prefix: 'rawnode_media_fs', historyLimit: 128, maxSeries: 256 },
    health: { enabled: true, heartbeatMs: 0, probe: false },
    limits: { maxBytes: '10mb', maxListItems: 100, maxListScan: 10_000 },
    policies: { defaultEffect: 'allow', roles: {}, rules: [] },
    metadata: { driver: 'memory', maxRecords: 10_000, maxSearchLimit: 100 },
    links: {
      storage: {
        enabled: true,
        source: 'public/storage',
        target: 'public/assets/images',
        url: '/assets/images',
        strategy: 'symlink',
        relative: true,
        copyOnUnsupported: true,
        createSource: true,
        required: true,
      },
    },
    mounts: {
      public: { driver: 'local', root: path.join(root, 'public/storage'), fsync: production, followSymlinks: false, visibility: 'public', required: true },
      memory: { driver: 'memory', maxBytes: '16mb' },
    },
  };
}
export default mediaFilesystemConfig();
