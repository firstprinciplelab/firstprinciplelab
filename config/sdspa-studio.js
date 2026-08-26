'use strict';
const truthy = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const falsy = new Set(['0', 'false', 'no', 'off', 'disabled']);
function bool(name, fallback = false) { const value = process.env[name]; if (value == null || value === '') return fallback; const normalized = String(value).trim().toLowerCase(); if (truthy.has(normalized)) return true; if (falsy.has(normalized)) return false; return fallback; }
function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) { const value = Number(process.env[name]); return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback; }
function csv(name, fallback = []) { const value = process.env[name]; return value == null || value === '' ? [...fallback] : [...new Set(String(value).split(',').map((item) => item.trim()).filter(Boolean))]; }
export default Object.freeze({
  enabled: bool('SDSPA_STUDIO_ENABLED', true),
  strict: bool('SDSPA_STUDIO_STRICT', true),
  paths: Object.freeze({
    definitions: Object.freeze({
      application: process.env.SDSPA_APPLICATIONS_PATH || 'app/Sdspa/Applications',
      page: process.env.SDSPA_PAGES_PATH || 'app/Sdspa/Pages',
      layout: process.env.SDSPA_LAYOUTS_PATH || 'app/Sdspa/Layouts',
      region: process.env.SDSPA_REGIONS_PATH || 'app/Sdspa/Regions',
      module: process.env.SDSPA_MODULES_PATH || 'app/Sdspa/Modules',
      asset: process.env.SDSPA_ASSETS_PATH || 'app/Sdspa/Assets',
      form: process.env.SDSPA_FORMS_PATH || 'app/Sdspa/Forms',
      integration: process.env.SDSPA_INTEGRATIONS_PATH || 'app/Sdspa/Integrations',
    }),
    stories: process.env.SDSPA_STORIES_PATH || 'resources/sdspa/stories',
    views: process.env.SDSPA_VIEWS_PATH || 'resources/views/sdspa',
    importmap: process.env.SDSPA_IMPORTMAP_PATH || 'config/importmap.js',
    manifest: process.env.SDSPA_STUDIO_MANIFEST_PATH || 'storage/framework/sdspa/manifests/sdspa-manifest.json',
    previews: process.env.SDSPA_STUDIO_PREVIEW_PATH || 'storage/framework/sdspa/previews',
    snapshots: process.env.SDSPA_STUDIO_SNAPSHOT_PATH || 'storage/framework/sdspa/snapshots',
  }),
  manifest: Object.freeze({ required: bool('SDSPA_STUDIO_MANIFEST_REQUIRED', false), verifyOnBoot: bool('SDSPA_STUDIO_MANIFEST_VERIFY_ON_BOOT', false) }),
  security: Object.freeze({
    sameOrigin: bool('SDSPA_SECURITY_SAME_ORIGIN', true),
    rejectInlineScripts: bool('SDSPA_REJECT_INLINE_SCRIPTS', true),
    allowedModulePrefixes: csv('SDSPA_MODULE_PREFIXES', ['#', '/assets/js/']),
    allowedOrigins: csv('SDSPA_STUDIO_ALLOWED_ORIGINS', []),
  }),
  limits: Object.freeze({
    definitions: int('SDSPA_STUDIO_MAX_DEFINITIONS', 20_000, 1, 100_000),
    stories: int('SDSPA_STUDIO_MAX_STORIES', 20_000, 1, 100_000),
    pages: int('SDSPA_STUDIO_MAX_PAGES', 20_000, 1, 100_000),
    assets: int('SDSPA_STUDIO_MAX_ASSETS', 20_000, 1, 100_000),
    previewHtmlBytes: int('SDSPA_STUDIO_MAX_PREVIEW_HTML_BYTES', 4 * 1024 * 1024, 1024, 64 * 1024 * 1024),
  }),
  localServer: Object.freeze({ host: process.env.SDSPA_STUDIO_HOST || '127.0.0.1', port: int('SDSPA_STUDIO_PORT', 0, 0, 65535), requireToken: bool('SDSPA_STUDIO_REQUIRE_TOKEN', true), readOnly: true }),
});
