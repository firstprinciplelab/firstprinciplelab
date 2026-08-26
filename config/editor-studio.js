'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}
function list(name, fallback = []) {
  const value = process.env[name];
  const input = value == null || value === '' ? fallback : String(value).split(',');
  return Array.from(new Set(input.map((entry) => String(entry).trim()).filter(Boolean)));
}

export default Object.freeze({
  enabled: bool('EDITOR_STUDIO_ENTERPRISE_ENABLED', true),
  environment,
  strict: bool('EDITOR_STUDIO_STRICT', production),
  failFast: bool('EDITOR_STUDIO_FAIL_FAST', production),

  paths: Object.freeze({
    definitions: process.env.EDITOR_DEFINITIONS_PATH || 'app/Editors/Definitions',
    stories: process.env.EDITOR_STORIES_PATH || 'resources/editor/stories',
    views: process.env.EDITOR_VIEWS_PATH || 'resources/views/editor',
    clients: process.env.EDITOR_CLIENT_PATH || 'resources/assets/js/editor/app',
    manifest: process.env.EDITOR_MANIFEST_PATH || 'storage/framework/editor/manifests/editor-manifest.json',
    previews: process.env.EDITOR_PREVIEW_PATH || 'storage/framework/editor/previews',
    publications: process.env.EDITOR_PUBLICATION_PATH || 'storage/framework/editor/publications',
    comments: process.env.EDITOR_COMMENT_PATH || 'storage/framework/editor/comments',
    snapshots: process.env.EDITOR_SNAPSHOT_PATH || 'tests/Editor/__snapshots__',
  }),

  manifest: Object.freeze({
    enabled: bool('EDITOR_MANIFEST_ENABLED', true),
    required: bool('EDITOR_MANIFEST_REQUIRED', production),
    verifyOnBoot: bool('EDITOR_MANIFEST_VERIFY_ON_BOOT', production),
    buildOnBoot: bool('EDITOR_MANIFEST_BUILD_ON_BOOT', false),
    includeStories: bool('EDITOR_MANIFEST_INCLUDE_STORIES', true),
    strictClient: bool('EDITOR_REQUIRE_COMPILED_SCHEMA', production),
  }),

  schema: Object.freeze({
    parityRequired: bool('EDITOR_SCHEMA_PARITY_REQUIRED', true),
    requireExplicitRenderers: bool('EDITOR_SCHEMA_REQUIRE_RENDERERS', production),
    driftPolicy: process.env.EDITOR_CONFIG_DRIFT_POLICY || (production ? 'error' : 'warn'),
  }),

  variables: Object.freeze({
    unknown: process.env.EDITOR_TEMPLATE_UNKNOWN_VARIABLES || (production ? 'error' : 'warn'),
    missing: process.env.EDITOR_TEMPLATE_MISSING_VARIABLES || 'error',
    maxBytes: integer('EDITOR_TEMPLATE_MAX_VARIABLE_BYTES', 1024 * 1024, 1024),
    maxDepth: integer('EDITOR_TEMPLATE_MAX_VARIABLE_DEPTH', 24, 1, 128),
    maxKeys: integer('EDITOR_TEMPLATE_MAX_VARIABLE_KEYS', 4096, 1, 100000),
  }),

  publications: Object.freeze({
    enabled: bool('EDITOR_PUBLICATIONS', true),
    immutable: bool('EDITOR_PUBLICATION_IMMUTABLE', true),
    requireDurable: bool('EDITOR_PUBLICATION_REQUIRE_DURABLE', production),
    integrity: bool('EDITOR_PUBLICATION_INTEGRITY', true),
    integrityAlgorithm: process.env.EDITOR_PUBLICATION_INTEGRITY_ALGORITHM || (process.env.EDITOR_PUBLICATION_INTEGRITY_KEY ? 'hmac-sha256' : 'sha256'),
    integrityKey: process.env.EDITOR_PUBLICATION_INTEGRITY_KEY || '',
    integrityKeyId: process.env.EDITOR_PUBLICATION_INTEGRITY_KEY_ID || null,
    collection: process.env.EDITOR_PUBLICATIONS_COLLECTION || 'editor_publications',
  }),

  comments: Object.freeze({
    enabled: bool('EDITOR_COMMENTS_PERSISTENT', true),
    requireDurable: bool('EDITOR_COMMENT_REQUIRE_DURABLE', production),
    collection: process.env.EDITOR_COMMENTS_COLLECTION || 'editor_comments',
    maxBytes: integer('EDITOR_COMMENT_MAX_BYTES', 64 * 1024, 128),
    maxThreadsPerDocument: integer('EDITOR_COMMENT_MAX_THREADS_PER_DOCUMENT', 10000, 1),
  }),

  preview: Object.freeze({
    writeArtifacts: bool('EDITOR_PREVIEW_WRITE', true),
    maxBytes: integer('EDITOR_PREVIEW_MAX_BYTES', 16 * 1024 * 1024, 1024),
    formats: Object.freeze(list('EDITOR_PREVIEW_FORMATS', ['html', 'markdown', 'text', 'json'])),
  }),

  snapshots: Object.freeze({
    enabled: bool('EDITOR_SNAPSHOTS_ENABLED', true),
  }),

  localServer: Object.freeze({
    host: process.env.EDITOR_STUDIO_LOCAL_HOST || '127.0.0.1',
    port: integer('EDITOR_STUDIO_LOCAL_PORT', 0, 0, 65535),
    requireToken: bool('EDITOR_STUDIO_LOCAL_REQUIRE_TOKEN', true),
    token: process.env.EDITOR_STUDIO_LOCAL_TOKEN || '',
    maxResponseBytes: integer('EDITOR_STUDIO_LOCAL_MAX_RESPONSE_BYTES', 4 * 1024 * 1024, 1024),
  }),

  cli: Object.freeze({
    mutations: bool('EDITOR_CLI_MUTATIONS', false),
    publish: bool('EDITOR_CLI_PUBLISH', false),
    requireReason: bool('EDITOR_CLI_REQUIRE_REASON', true),
    allowedOperations: Object.freeze(list('EDITOR_CLI_ALLOWED_OPERATIONS', [])),
    allowedDefinitions: Object.freeze(list('EDITOR_CLI_ALLOWED_DEFINITIONS', [])),
  }),

  generation: Object.freeze({
    allowedModes: Object.freeze(['plain-text', 'markdown', 'block', 'structured', 'template', 'collaborative']),
  }),

  lifecycle: Object.freeze({
    initializeOnBoot: bool('EDITOR_STUDIO_INITIALIZE_ON_BOOT', true),
    closeTimeoutMs: integer('EDITOR_STUDIO_CLOSE_TIMEOUT_MS', 10000, 0),
  }),
});
