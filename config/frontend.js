'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
function bool(name, fallback = false) { const value = process.env[name]; if (value == null || value === '') return fallback; const normalized = String(value).trim().toLowerCase(); if (TRUE.has(normalized)) return true; if (FALSE.has(normalized)) return false; return fallback; }
function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) { const value = Number(process.env[name]); return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback; }
function csv(name, fallback = []) { const value = process.env[name]; return value == null || value === '' ? [...fallback] : [...new Set(String(value).split(',').map((item) => item.trim()).filter(Boolean))]; }
const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

export default Object.freeze({
  enabled: bool('FRONTEND_ENABLED', true),
  profile: process.env.FRONTEND_PROFILE || (production ? 'production' : 'enterprise'),
  mode: process.env.FRONTEND_MODE || 'spa',
  basePath: process.env.FRONTEND_BASE_PATH || '/app',
  entry: process.env.FRONTEND_ENTRY || '/assets/js/app/index.js',
  outlet: process.env.FRONTEND_OUTLET || '#app',
  strictImports: bool('FRONTEND_STRICT_IMPORTS', true),
  diagnostics: bool('FRONTEND_DIAGNOSTICS', !production),
  paths: Object.freeze({
    definitions: Object.freeze(csv('FRONTEND_DEFINITIONS_PATHS', ['app/Frontend/Applications', 'app/Frontend/Definitions'])),
    stories: process.env.FRONTEND_STORIES_PATH || 'resources/frontend/stories',
    views: process.env.FRONTEND_VIEWS_PATH || 'resources/views/frontend',
    importmap: process.env.FRONTEND_IMPORTMAP_PATH || 'config/importmap.js',
    manifest: process.env.FRONTEND_MANIFEST_PATH || 'storage/framework/frontend/manifests/application.json',
    manifestModule: process.env.FRONTEND_MANIFEST_MODULE || 'resources/assets/js/app/manifest.js',
    previews: process.env.FRONTEND_PREVIEW_PATH || 'storage/framework/frontend/previews',
    snapshots: process.env.FRONTEND_SNAPSHOT_PATH || 'storage/framework/frontend/snapshots',
  }),
  limits: Object.freeze({
    files: int('FRONTEND_MAX_FILES', 20_000, 1), applications: int('FRONTEND_MAX_APPLICATIONS', 4096, 1), stories: int('FRONTEND_MAX_STORIES', 10_000, 1),
    routes: int('FRONTEND_MAX_ROUTES', 4096, 1), components: int('FRONTEND_MAX_COMPONENTS', 4096, 1), manifestBytes: int('FRONTEND_MAX_MANIFEST_BYTES', 4 * 1024 * 1024, 1024),
    ssrHtmlBytes: int('FRONTEND_SSR_MAX_HTML_BYTES', 4 * 1024 * 1024, 1024), renderTimeoutMs: int('FRONTEND_RENDER_TIMEOUT_MS', 15_000, 0),
  }),
  manifest: Object.freeze({ required: bool('FRONTEND_MANIFEST_REQUIRED', false), verifyOnBoot: bool('FRONTEND_MANIFEST_VERIFY_ON_BOOT', false) }),
  hydration: Object.freeze({ strategy: process.env.FRONTEND_HYDRATION_STRATEGY || 'immediate', timeoutMs: int('FRONTEND_HYDRATION_TIMEOUT_MS', 15_000, 0) }),
  security: Object.freeze({ strict: bool('FRONTEND_SECURITY_STRICT', true), allowUnsafeHtml: bool('FRONTEND_ALLOW_UNSAFE_HTML', false), allowedExternalOrigins: Object.freeze(csv('FRONTEND_ALLOWED_EXTERNAL_ORIGINS')) }),
  localServer: Object.freeze({ host: process.env.FRONTEND_STUDIO_HOST || '127.0.0.1', port: int('FRONTEND_STUDIO_PORT', 0, 0, 65535), requireToken: bool('FRONTEND_STUDIO_REQUIRE_TOKEN', true) }),
});
