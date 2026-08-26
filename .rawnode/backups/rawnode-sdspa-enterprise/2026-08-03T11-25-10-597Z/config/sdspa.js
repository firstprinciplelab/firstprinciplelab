'use strict';

const bool = (name, fallback) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled']
    .includes(String(value).trim().toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  enabled: bool('SDSPA_ENABLED', true),
  target: '#app',
  layoutTarget: '#rn-docs-layout',

  // Server-rendered Markdown should be replaced cleanly, then enhanced.
  morph: false,
  preserveScroll: true,
  titleStrategy: 'server',
  regions: ['#layout-menu'],

  middleware: [],

  protocol: {
    version: 2,
    acceptedHeader: true,
    manifest: true,
  },

  lifecycle: {
    modulesRequired: bool('SDSPA_MODULES_REQUIRED', true),
    unmountTimeoutMs: int('SDSPA_UNMOUNT_TIMEOUT_MS', 5000),
    mountTimeoutMs: int('SDSPA_MOUNT_TIMEOUT_MS', 15000),
  },

  assets: {
    waitForStyles: true,
    waitForCriticalImages: true,
    styleTimeoutMs: int('SDSPA_STYLE_TIMEOUT_MS', 10000),
    scriptTimeoutMs: int('SDSPA_SCRIPT_TIMEOUT_MS', 15000),
    imageTimeoutMs: int('SDSPA_IMAGE_TIMEOUT_MS', 10000),
    failFast: bool('SDSPA_ASSET_FAIL_FAST', true),
    allowInlineScripts: bool('SDSPA_ALLOW_INLINE_SCRIPTS', false),
  },

  trace: {
    enabled: bool('SDSPA_TRACE', false),
    console: bool('SDSPA_TRACE_CONSOLE', false),
    historyLimit: int('SDSPA_TRACE_HISTORY', 50),
  },
};
