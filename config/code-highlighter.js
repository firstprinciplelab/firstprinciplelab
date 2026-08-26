'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
function bool(name, fallback = false) { const value = process.env[name]; return value == null || value === '' ? fallback : TRUE.has(String(value).trim().toLowerCase()); }
function int(name, fallback) { const value = Number(process.env[name]); return Number.isSafeInteger(value) ? value : fallback; }
function csv(name, fallback = []) { const value = process.env[name]; return value == null || value === '' ? [...fallback] : String(value).split(',').map((entry) => entry.trim()).filter(Boolean); }

const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

export default Object.freeze({
  enabled: process.env.CODE_HIGHLIGHTER_ENABLED !== 'false',
  profile: process.env.CODE_HIGHLIGHTER_PROFILE || (production ? 'production' : 'enterprise'),
  defaultLanguage: process.env.CODE_HIGHLIGHTER_LANGUAGE || 'rawpress',
  defaultTheme: process.env.CODE_HIGHLIGHTER_THEME || 'rawnode-auto',
  freezeInProduction: process.env.CODE_HIGHLIGHTER_FREEZE !== 'false',
  languagePacks: csv('CODE_HIGHLIGHTER_LANGUAGE_PACKS', ['enterprise']),
  limits: Object.freeze({
    maxSourceBytes: int('CODE_HIGHLIGHTER_MAX_SOURCE_BYTES', production ? 4 * 1024 * 1024 : 8 * 1024 * 1024),
    maxLines: int('CODE_HIGHLIGHTER_MAX_LINES', production ? 150_000 : 250_000),
    maxTokens: int('CODE_HIGHLIGHTER_MAX_TOKENS', production ? 500_000 : 1_000_000),
    maxOutputBytes: int('CODE_HIGHLIGHTER_MAX_OUTPUT_BYTES', production ? 16 * 1024 * 1024 : 32 * 1024 * 1024),
    maxHighlightRanges: int('CODE_HIGHLIGHTER_MAX_RANGES', 1_024),
    maxHighlightSpan: int('CODE_HIGHLIGHTER_MAX_HIGHLIGHT_SPAN', 150_000),
    deadlineMs: int('CODE_HIGHLIGHTER_DEADLINE_MS', production ? 10_000 : 15_000),
  }),
  cache: Object.freeze({
    enabled: process.env.CODE_HIGHLIGHTER_CACHE !== 'false',
    maxItems: int('CODE_HIGHLIGHTER_CACHE_ITEMS', 2_048),
    maxBytes: int('CODE_HIGHLIGHTER_CACHE_BYTES', 64 * 1024 * 1024),
  }),
  worker: Object.freeze({
    enabled: bool('CODE_HIGHLIGHTER_WORKER', true),
    thresholdBytes: int('CODE_HIGHLIGHTER_WORKER_THRESHOLD', 64 * 1024),
    timeoutMs: int('CODE_HIGHLIGHTER_WORKER_TIMEOUT', 30_000),
    maxQueued: int('CODE_HIGHLIGHTER_WORKER_MAX_QUEUED', 256),
    serverSize: int('CODE_HIGHLIGHTER_SERVER_WORKERS', 0),
    serverThresholdBytes: int('CODE_HIGHLIGHTER_SERVER_WORKER_THRESHOLD', 32 * 1024),
    serverMaxQueued: int('CODE_HIGHLIGHTER_SERVER_WORKER_MAX_QUEUED', 256),
    serverFailurePolicy: process.env.CODE_HIGHLIGHTER_SERVER_WORKER_FAILURE || 'text',
  }),
  ssr: Object.freeze({
    enabled: process.env.CODE_HIGHLIGHTER_SSR !== 'false',
    trusted: bool('CODE_HIGHLIGHTER_SSR_TRUSTED', production),
    includeFallback: process.env.CODE_HIGHLIGHTER_SSR_FALLBACK !== 'false',
  }),
  theme: Object.freeze({
    validate: process.env.CODE_HIGHLIGHTER_THEME_VALIDATE !== 'false',
    scopedColors: bool('CODE_HIGHLIGHTER_SCOPED_COLORS', false),
  }),
  observability: Object.freeze({
    enabled: process.env.CODE_HIGHLIGHTER_METRICS !== 'false',
    prefix: process.env.CODE_HIGHLIGHTER_METRICS_PREFIX || 'rawnode_code_highlighter',
    slowMs: int('CODE_HIGHLIGHTER_SLOW_MS', 25),
    historyLimit: int('CODE_HIGHLIGHTER_HISTORY', 256),
  }),
  studio: Object.freeze({
    enabled: bool('CODE_HIGHLIGHTER_STUDIO', !production),
    internalRoutes: bool('CODE_HIGHLIGHTER_STUDIO_ROUTES', !production),
    authorization: process.env.CODE_HIGHLIGHTER_STUDIO_ABILITY || 'code-highlighter.studio',
  }),
});
