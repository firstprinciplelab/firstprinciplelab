'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const bool = (name, fallback = false) => { const value = process.env[name]; if (value == null || value === '') return fallback; const normalized = String(value).trim().toLowerCase(); if (TRUE.has(normalized)) return true; if (FALSE.has(normalized)) return false; return fallback; };
const int = (name, fallback, min = 0) => { const value = Number(process.env[name]); return Number.isSafeInteger(value) && value >= min ? value : fallback; };
const csv = (name, fallback = []) => { const value = process.env[name]; return value == null || value === '' ? [...fallback] : String(value).split(',').map((item) => item.trim()).filter(Boolean); };
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();

export default Object.freeze({
  enabled: bool('STORAGE_STUDIO_ENABLED', true),
  strict: bool('STORAGE_STUDIO_STRICT', environment === 'production'),
  environment,
  discovery: { discoverOnBoot: bool('STORAGE_STUDIO_DISCOVER_ON_BOOT', false) },
  paths: {
    assets: process.env.STORAGE_DEFINITIONS_PATH || 'app/Storage/Assets',
    collections: process.env.STORAGE_COLLECTIONS_PATH || 'app/Storage/Collections',
    drivers: process.env.STORAGE_DRIVERS_PATH || 'app/Storage/Drivers',
    policies: process.env.STORAGE_POLICIES_PATH || 'app/Storage/Policies',
    pipelines: process.env.STORAGE_PIPELINES_PATH || 'app/Storage/Pipelines',
    listeners: process.env.STORAGE_LISTENERS_PATH || 'app/Storage/Listeners',
    controllers: process.env.STORAGE_CONTROLLERS_PATH || 'app/Http/Controllers/Storage',
    views: process.env.STORAGE_VIEWS_PATH || 'resources/views/storage',
    stories: process.env.STORAGE_STORIES_PATH || 'resources/storage/stories',
    previews: process.env.STORAGE_PREVIEW_PATH || 'storage/framework/storage/previews',
    manifest: process.env.STORAGE_MANIFEST_PATH || 'storage/framework/storage/manifest.json',
    snapshots: process.env.STORAGE_SNAPSHOTS_PATH || 'tests/Storage/__snapshots__',
    uploadSessions: process.env.STORAGE_UPLOAD_SESSIONS_PATH || 'storage/framework/storage/upload-sessions',
    tests: process.env.STORAGE_TESTS_PATH || 'tests/Storage',
  },
  limits: {
    maxVariableBytes: int('STORAGE_STUDIO_MAX_VARIABLE_BYTES', 256 * 1024),
    maxInspectionBytes: int('STORAGE_STUDIO_MAX_INSPECTION_BYTES', 256 * 1024),
    maxPreviewBytes: int('STORAGE_STUDIO_MAX_PREVIEW_BYTES', 16 * 1024 * 1024),
    maxRangeBytes: int('STORAGE_DOWNLOAD_MAX_RANGE_BYTES', 512 * 1024 * 1024),
    uploadSessionTtlMs: int('STORAGE_UPLOAD_SESSION_TTL_MS', 24 * 60 * 60 * 1000),
    uploadSessions: int('STORAGE_UPLOAD_SESSION_MAX_ITEMS', 100_000),
  },
  persistence: { uploadSessions: { driver: process.env.STORAGE_UPLOAD_SESSION_DRIVER || 'filesystem', collection: process.env.STORAGE_UPLOAD_SESSION_COLLECTION || 'storage_upload_sessions' } },
  rendering: { namespace: process.env.STORAGE_VIEW_NAMESPACE || 'storage' },
  quarantine: { mount: process.env.STORAGE_QUARANTINE_MOUNT || 'quarantine', prefix: process.env.STORAGE_QUARANTINE_PREFIX || 'quarantine' },
  retention: { defaultMs: int('STORAGE_RETENTION_DEFAULT_MS', 0), trashPrefix: process.env.STORAGE_TRASH_PREFIX || '.trash' },
  cli: { mutationsEnabled: bool('STORAGE_CLI_MUTATIONS', false), liveEnabled: bool('STORAGE_CLI_LIVE', false), allowedOperations: csv('STORAGE_CLI_ALLOWED_OPERATIONS'), allowedMounts: csv('STORAGE_CLI_ALLOWED_MOUNTS'), requireReason: bool('STORAGE_CLI_REQUIRE_REASON', environment === 'production') },
  studio: { host: process.env.STORAGE_STUDIO_HOST || '127.0.0.1', port: int('STORAGE_STUDIO_PORT', 0), requireToken: bool('STORAGE_STUDIO_REQUIRE_TOKEN', true) },
  http: { prefix: process.env.STORAGE_HTTP_PREFIX || '/storage' },
  events: { historyLimit: int('STORAGE_EVENT_HISTORY', 100) },
});
