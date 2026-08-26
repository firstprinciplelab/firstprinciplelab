'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function integer(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}
function list(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';

export default Object.freeze({
  enabled: bool('PHONE_STUDIO_ENABLED', true),
  strict: bool('PHONE_STUDIO_STRICT', production),
  environment,

  discovery: Object.freeze({
    discoverOnBoot: bool('PHONE_STUDIO_DISCOVER_ON_BOOT', false),
  }),

  paths: Object.freeze({
    definitions: process.env.PHONE_DEFINITIONS_PATH || 'app/Phone/Messages',
    policies: process.env.PHONE_POLICIES_PATH || 'app/Phone/Policies',
    inbound: process.env.PHONE_INBOUND_PATH || 'app/Phone/Inbound',
    listeners: process.env.PHONE_LISTENERS_PATH || 'app/Listeners',
    views: process.env.PHONE_VIEWS_PATH || 'resources/views/phone',
    stories: process.env.PHONE_STORIES_PATH || 'resources/phone/stories',
    previews: process.env.PHONE_PREVIEW_PATH || 'storage/framework/phone/previews',
    manifest: process.env.PHONE_MANIFEST_PATH || 'storage/framework/phone/manifest.json',
    snapshots: process.env.PHONE_SNAPSHOT_PATH || 'tests/Phone/__snapshots__',
    messageSnapshots: process.env.PHONE_MESSAGE_SNAPSHOT_PATH || 'storage/framework/phone/messages',
    tests: process.env.PHONE_TESTS_PATH || 'tests/Phone',
  }),

  limits: Object.freeze({
    maxVariableBytes: integer('PHONE_TEMPLATE_MAX_VARIABLE_BYTES', 262144, 1024),
    maxBodyBytes: integer('PHONE_TEMPLATE_MAX_BODY_BYTES', 65536, 1024),
    maxSegments: integer('PHONE_TEMPLATE_MAX_SEGMENTS', 20, 1, 100),
    warnSegments: integer('PHONE_TEMPLATE_WARN_SEGMENTS', 3, 1, 100),
    renderTimeoutMs: integer('PHONE_TEMPLATE_RENDER_TIMEOUT_MS', 10000, 1),
    batchConcurrency: integer('PHONE_BATCH_CONCURRENCY', 4, 1, 64),
    batchMaxRecipients: integer('PHONE_BATCH_MAX_RECIPIENTS', 10000, 1, 1000000),
  }),

  rendering: Object.freeze({ namespace: process.env.PHONE_VIEW_NAMESPACE || 'phone' }),
  recipientHashSecret: process.env.PHONE_RECIPIENT_HASH_SECRET || '',

  cli: Object.freeze({
    sendEnabled: bool('PHONE_CLI_SEND_ENABLED', false),
    liveEnabled: bool('PHONE_CLI_LIVE_ENABLED', false),
    allowedRecipients: Object.freeze(list('PHONE_CLI_ALLOWED_RECIPIENTS')),
    allowedPrefixes: Object.freeze(list('PHONE_CLI_ALLOWED_PREFIXES')),
    allowedProviders: Object.freeze(list('PHONE_CLI_ALLOWED_PROVIDERS', ['fake', 'log', 'null'])),
    requireIdempotency: bool('PHONE_CLI_REQUIRE_IDEMPOTENCY', true),
    requireReason: bool('PHONE_CLI_REQUIRE_REASON', true),
  }),

  studio: Object.freeze({
    host: process.env.PHONE_STUDIO_HOST || '127.0.0.1',
    port: integer('PHONE_STUDIO_PORT', 0, 0, 65535),
    requireToken: bool('PHONE_STUDIO_REQUIRE_TOKEN', true),
  }),
});
