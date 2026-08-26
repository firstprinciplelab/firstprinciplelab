'use strict';

const yes = (value, fallback = false) => value == null || value === '' ? fallback : ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export default Object.freeze({
  enabled: yes(process.env.LIVE_STUDIO_ENABLED, true),
  strict: yes(process.env.LIVE_STUDIO_STRICT, process.env.NODE_ENV === 'production'),
  definitions: (process.env.LIVE_STUDIO_DEFINITION_PATHS || 'app/Http/Live,app/Live').split(',').map((value) => value.trim()).filter(Boolean),
  stories: process.env.LIVE_STUDIO_STORIES_PATH || 'resources/live/stories',
  manifest: {
    enabled: yes(process.env.LIVE_STUDIO_MANIFEST_ENABLED, true),
    path: process.env.LIVE_STUDIO_MANIFEST_PATH || 'storage/framework/live/manifests/live-studio.json',
    required: yes(process.env.LIVE_STUDIO_MANIFEST_REQUIRED, process.env.NODE_ENV === 'production'),
    verifyOnBoot: yes(process.env.LIVE_STUDIO_MANIFEST_VERIFY_ON_BOOT, process.env.NODE_ENV === 'production'),
  },
  preview: {
    path: process.env.LIVE_STUDIO_PREVIEW_PATH || 'storage/framework/live/previews',
    timeoutMs: number(process.env.LIVE_STUDIO_PREVIEW_TIMEOUT_MS, 10000),
    maxHtmlBytes: number(process.env.LIVE_STUDIO_PREVIEW_MAX_HTML_BYTES, 2097152),
  },
  snapshots: { path: process.env.LIVE_STUDIO_SNAPSHOT_PATH || 'storage/framework/live/snapshots' },
  tree: {
    strictKeys: yes(process.env.LIVE_STUDIO_TREE_STRICT_KEYS, process.env.NODE_ENV === 'production'),
    maxDepth: number(process.env.LIVE_STUDIO_TREE_MAX_DEPTH, 32),
    maxChildren: number(process.env.LIVE_STUDIO_TREE_MAX_CHILDREN, 1000),
    maxNodes: number(process.env.LIVE_STUDIO_TREE_MAX_NODES, 10000),
  },
  collaboration: {
    enabled: yes(process.env.LIVE_STUDIO_COLLABORATION, true),
    presence: yes(process.env.LIVE_STUDIO_PRESENCE, true),
    operationLimit: number(process.env.LIVE_STUDIO_OPERATION_LIMIT, 1000),
  },
  server: {
    host: process.env.LIVE_STUDIO_HOST || '127.0.0.1',
    port: number(process.env.LIVE_STUDIO_PORT, 0),
    token: process.env.LIVE_STUDIO_TOKEN || null,
  },
  cli: {
    mutations: yes(process.env.LIVE_STUDIO_CLI_MUTATIONS, false),
    actions: yes(process.env.LIVE_STUDIO_CLI_ACTIONS, false),
    requireReason: yes(process.env.LIVE_STUDIO_CLI_REQUIRE_REASON, true),
  },
});
