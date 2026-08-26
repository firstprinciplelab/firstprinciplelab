'use strict';

import {
  deepFreeze,
  isPlainObject,
  normalizeBoolean,
  normalizeDuration,
  normalizeList,
  positiveInteger,
} from './support.js';
import { SdspaConfigurationError } from './errors.js';
import { resolveSdspaCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  profile: 'enterprise',
  layout: 'layouts.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  layoutOnSpa: true,
  morph: true,
  preserveScroll: true,
  titleStrategy: 'server',
  regions: Object.freeze([]),
  middleware: Object.freeze([]),
  protocol: Object.freeze({
    version: 3,
    acceptedVersions: Object.freeze([3, 2]),
    requestHeaders: Object.freeze(['X-RawNode-SDSPA', 'X-RawNode-SPA', 'X-RawPress-SPA', 'X-RN-SDSPA']),
    queryKeys: Object.freeze(['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']),
    html: true,
    json: true,
    navigationResponse: 'json',
    maxManifestBytes: 512 * 1024,
    maxHeaderBytes: 16 * 1024,
  }),
  head: Object.freeze({
    enabled: true,
    managedAttribute: 'data-rn-head-key',
    shellAttribute: 'data-rn-head-shell',
    allowInlineScripts: false,
    allowJsonLd: true,
  }),
  navigation: Object.freeze({
    enabled: true,
    sameOrigin: true,
    interceptLinks: true,
    interceptForms: true,
    interceptMultipart: false,
    interceptUnsafeForms: false,
    timeoutMs: 30_000,
    allowedPrefixes: Object.freeze(['/']),
    deny: Object.freeze([]),
    allowedModulePathPrefixes: Object.freeze(['/assets/js/']),
    allowedAssetPathPrefixes: Object.freeze(['/assets/']),
    redirectLimit: 10,
    fallback: 'reload',
  }),
  history: Object.freeze({ enabled: true, restoreOnPop: true, stateBytes: 64 * 1024 }),
  scroll: Object.freeze({ restore: true, topOnNavigate: true, preserveContainers: true }),
  focus: Object.freeze({ restore: true, target: null, announce: true }),
  client: Object.freeze({ enabled: true, scriptPath: '/assets/js/rawnode-sdspa.js', autoStart: true, exposeGlobal: true }),
  lifecycle: Object.freeze({ modulesRequired: true, unmountTimeoutMs: 5_000, mountTimeoutMs: 15_000, hydrationTimeoutMs: 15_000, liveTimeoutMs: 10_000, editorTimeoutMs: 15_000 }),
  assets: Object.freeze({
    waitForStyles: true,
    waitForCriticalImages: true,
    styleTimeoutMs: 10_000,
    scriptTimeoutMs: 15_000,
    imageTimeoutMs: 10_000,
    failFast: true,
    allowInlineScripts: false,
    allowClassicScripts: false,
    allowInlineStyles: false,
    maxRecords: 10_000,
    maxPerPage: 512,
    allowedModulePrefixes: Object.freeze(['#', '/assets/js/', './', '../']),
    allowedOrigins: Object.freeze([]),
  }),
  prefetch: Object.freeze({ enabled: true, mode: 'intent', intent: true, maxConcurrent: 2, maxEntries: 64, maxBytes: 8 * 1024 * 1024, ttlMs: 30_000, hoverDelayMs: 75 }),
  cache: Object.freeze({ enabled: true, maxEntries: 64, maxBytes: 16 * 1024 * 1024, ttlMs: 30_000, offline: 'last-success' }),
  security: Object.freeze({ sameOrigin: true, allowedOrigins: Object.freeze([]), allowedRedirectOrigins: Object.freeze([]), requireNonceForScripts: false, failOnCrossOrigin: false, rejectInlineScripts: true, redact: true }),
  diagnostics: Object.freeze({ enabled: true, internalRoutes: false, authorize: null, basePath: '/__rawnode/sdspa' }),
  metrics: Object.freeze({ enabled: true, prefix: 'rawnode_sdspa', historyLimit: 256 }),
  trace: Object.freeze({ enabled: false, console: false, historyLimit: 100, redact: true }),
  middlewareLayer: Object.freeze({ enabled: true, global: true, allowedMethods: Object.freeze(['GET', 'HEAD']), markAccepted: true }),
  manifest: Object.freeze({ maxRoutes: 10_000, maxAssets: 10_000, strict: false }),
  limits: Object.freeze({ maxHtmlBytes: 4 * 1024 * 1024, maxAssets: 512, maxRegions: 128, maxStateBytes: 512 * 1024, maxTitleBytes: 8 * 1024 }),
  authoring: Object.freeze({
    enabled: true,
    defaultApplication: 'default',
    defaultShell: 'default',
    defaultShellKey: null,
    viewRoot: 'sdspa.pages',
    exposeOrigins: false,
    freezeOnBoot: false,
    applications: Object.freeze([]),
    shells: Object.freeze([]),
    pages: Object.freeze([]),
    discovery: Object.freeze({
      enabled: true,
      maxFiles: 10_000,
      paths: Object.freeze({
        applications: 'app/Sdspa/Applications',
        shells: 'app/Sdspa/Layouts',
        pages: 'app/Sdspa/Pages',
      }),
    }),
    manifest: Object.freeze({
      enabled: true,
      required: false,
      path: 'storage/framework/sdspa/application-manifest.json',
    }),
    limits: Object.freeze({
      maxApplications: 256,
      maxShells: 1_024,
      maxPages: 50_000,
    }),
  }),
  experience: Object.freeze({
    feedback: Object.freeze({
      enabled: true,
      delayMs: 120,
      minimumVisibleMs: 180,
      progressSelector: '#rn-sdspa-progress,[data-rn-sdspa-progress]',
      announce: true,
      errorUi: true,
    }),
    duplicateWindowMs: 750,
    dirtyForms: Object.freeze({
      enabled: true,
      message: 'You have unsaved changes. Leave this page?',
    }),
  }),
  compatibility: Object.freeze({ profile: 'enterprise' }),
});

export class SdspaConfiguration {
  constructor(input = {}) {
    const supplied = input instanceof SdspaConfiguration ? input.value : input;
    const profileName = supplied?.compatibility?.profile || supplied?.profile || DEFAULTS.profile;
    const compatibility = resolveSdspaCompatibilityProfile(profileName, supplied?.compatibility || {});
    this.value = deepFreeze(normalizeConfiguration(deepMerge(DEFAULTS, compatibility.defaults || {}, supplied || {}), compatibility));
    this.profile = compatibility;
    Object.freeze(this);
  }

  static from(input = {}) {
    return input instanceof SdspaConfiguration ? input : new SdspaConfiguration(input);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const segment of String(path).split('.')) {
      if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, segment)) return fallback;
      cursor = cursor[segment];
    }
    return cursor === undefined ? fallback : cursor;
  }

  toJSON() { return cloneValue(this.value); }
}

export const SDSPA_CONFIGURATION_DEFAULTS = DEFAULTS;

function normalizeConfiguration(source, compatibility) {
  const output = deepMerge(DEFAULTS, source);
  output.enabled = normalizeBoolean(output.enabled, true);
  output.profile = String(output.profile || compatibility.name || 'enterprise');
  output.layout = output.layout === false ? false : normalizeNonEmpty(output.layout, 'layouts.app');
  output.target = normalizeSelector(output.target, '#app', 'target');
  output.layoutTarget = normalizeSelector(output.layoutTarget, '#rn-layout', 'layoutTarget');
  output.layoutOnSpa = normalizeBoolean(output.layoutOnSpa, true);
  output.morph = normalizeBoolean(output.morph, true);
  output.preserveScroll = normalizeBoolean(output.preserveScroll, true);
  output.titleStrategy = ['server', 'client', 'preserve'].includes(String(output.titleStrategy)) ? String(output.titleStrategy) : 'server';
  output.regions = normalizeList(output.regions).slice(0, 128);
  output.middleware = normalizeList(output.middleware).slice(0, 128);

  output.protocol.version = positiveInteger(output.protocol.version, 3, 2, 3);
  output.protocol.acceptedVersions = [...new Set((Array.isArray(output.protocol.acceptedVersions) ? output.protocol.acceptedVersions : [3, 2]).map(Number).filter((value) => Number.isInteger(value) && value >= 2 && value <= 3))];
  if (!output.protocol.acceptedVersions.includes(output.protocol.version)) output.protocol.acceptedVersions.unshift(output.protocol.version);
  output.protocol.requestHeaders = normalizeList(output.protocol.requestHeaders, DEFAULTS.protocol.requestHeaders).slice(0, 32);
  output.protocol.queryKeys = normalizeList(output.protocol.queryKeys, DEFAULTS.protocol.queryKeys).slice(0, 32);
  output.protocol.html = normalizeBoolean(output.protocol.html, true);
  output.protocol.json = normalizeBoolean(output.protocol.json, true);
  output.protocol.navigationResponse = output.protocol.navigationResponse === 'html' ? 'html' : 'json';
  output.protocol.maxManifestBytes = positiveInteger(output.protocol.maxManifestBytes, DEFAULTS.protocol.maxManifestBytes, 1024, 16 * 1024 * 1024);
  output.protocol.maxHeaderBytes = positiveInteger(output.protocol.maxHeaderBytes, DEFAULTS.protocol.maxHeaderBytes, 1024, 128 * 1024);

  output.navigation.timeoutMs = normalizeDuration(output.navigation.timeoutMs, 30_000);
  output.navigation.allowedPrefixes = normalizeList(output.navigation.allowedPrefixes, ['/']);
  output.navigation.deny = normalizeList(output.navigation.deny);
  output.navigation.allowedModulePathPrefixes = normalizeList(output.navigation.allowedModulePathPrefixes, ['/assets/js/']);
  output.navigation.allowedAssetPathPrefixes = normalizeList(output.navigation.allowedAssetPathPrefixes, ['/assets/']);
  output.navigation.redirectLimit = positiveInteger(output.navigation.redirectLimit, 10, 0, 50);
  output.navigation.fallback = ['reload', 'error', 'none'].includes(output.navigation.fallback) ? output.navigation.fallback : 'reload';
  for (const key of ['enabled', 'sameOrigin', 'interceptLinks', 'interceptForms', 'interceptMultipart', 'interceptUnsafeForms']) output.navigation[key] = normalizeBoolean(output.navigation[key], DEFAULTS.navigation[key]);

  output.history.stateBytes = positiveInteger(output.history.stateBytes, DEFAULTS.history.stateBytes, 1024, 4 * 1024 * 1024);
  output.history.enabled = normalizeBoolean(output.history.enabled, true);
  output.history.restoreOnPop = normalizeBoolean(output.history.restoreOnPop, true);
  output.scroll.restore = normalizeBoolean(output.scroll.restore, true);
  output.scroll.topOnNavigate = normalizeBoolean(output.scroll.topOnNavigate, true);
  output.scroll.preserveContainers = normalizeBoolean(output.scroll.preserveContainers, true);
  output.focus.restore = normalizeBoolean(output.focus.restore, true);
  output.focus.announce = normalizeBoolean(output.focus.announce, true);

  output.client.enabled = normalizeBoolean(output.client.enabled, true);
  output.client.autoStart = normalizeBoolean(output.client.autoStart, true);
  output.client.exposeGlobal = normalizeBoolean(output.client.exposeGlobal, true);
  output.client.scriptPath = normalizeNonEmpty(output.client.scriptPath, DEFAULTS.client.scriptPath);

  for (const key of ['unmountTimeoutMs', 'mountTimeoutMs', 'hydrationTimeoutMs', 'liveTimeoutMs', 'editorTimeoutMs']) output.lifecycle[key] = normalizeDuration(output.lifecycle[key], DEFAULTS.lifecycle[key]);
  output.lifecycle.modulesRequired = normalizeBoolean(output.lifecycle.modulesRequired, true);

  for (const key of ['styleTimeoutMs', 'scriptTimeoutMs', 'imageTimeoutMs']) output.assets[key] = normalizeDuration(output.assets[key], DEFAULTS.assets[key]);
  for (const key of ['waitForStyles', 'waitForCriticalImages', 'failFast', 'allowInlineScripts', 'allowClassicScripts', 'allowInlineStyles']) output.assets[key] = normalizeBoolean(output.assets[key], DEFAULTS.assets[key]);
  output.assets.maxRecords = positiveInteger(output.assets.maxRecords, DEFAULTS.assets.maxRecords, 32, 100_000);
  output.assets.maxPerPage = positiveInteger(output.assets.maxPerPage, DEFAULTS.assets.maxPerPage, 1, 10_000);
  output.assets.allowedModulePrefixes = normalizeList(output.assets.allowedModulePrefixes, DEFAULTS.assets.allowedModulePrefixes);
  output.assets.allowedOrigins = normalizeList(output.assets.allowedOrigins);

  normalizeBoundedCache(output.prefetch, DEFAULTS.prefetch);
  output.prefetch.enabled = normalizeBoolean(output.prefetch.enabled, true);
  output.prefetch.intent = normalizeBoolean(output.prefetch.intent, true);
  output.prefetch.maxConcurrent = positiveInteger(output.prefetch.maxConcurrent, 2, 1, 32);
  output.prefetch.hoverDelayMs = normalizeDuration(output.prefetch.hoverDelayMs, 75);
  normalizeBoundedCache(output.cache, DEFAULTS.cache);
  output.cache.enabled = normalizeBoolean(output.cache.enabled, true);

  output.security.sameOrigin = normalizeBoolean(output.security.sameOrigin, true);
  output.security.allowedOrigins = normalizeList(output.security.allowedOrigins);
  output.security.allowedRedirectOrigins = normalizeList(output.security.allowedRedirectOrigins);
  for (const key of ['requireNonceForScripts', 'failOnCrossOrigin', 'rejectInlineScripts', 'redact']) output.security[key] = normalizeBoolean(output.security[key], DEFAULTS.security[key]);
  if (output.security.rejectInlineScripts) output.assets.allowInlineScripts = false;

  output.diagnostics.enabled = normalizeBoolean(output.diagnostics.enabled, true);
  output.diagnostics.internalRoutes = normalizeBoolean(output.diagnostics.internalRoutes, false);
  output.diagnostics.basePath = normalizePath(output.diagnostics.basePath, DEFAULTS.diagnostics.basePath);
  output.metrics.enabled = normalizeBoolean(output.metrics.enabled, true);
  output.metrics.historyLimit = positiveInteger(output.metrics.historyLimit, 256, 1, 100_000);
  output.metrics.prefix = normalizeMetricPrefix(output.metrics.prefix);
  output.trace.enabled = normalizeBoolean(output.trace.enabled, false);
  output.trace.console = normalizeBoolean(output.trace.console, false);
  output.trace.redact = normalizeBoolean(output.trace.redact, true);
  output.trace.historyLimit = positiveInteger(output.trace.historyLimit, 100, 1, 100_000);

  output.middlewareLayer.enabled = normalizeBoolean(output.middlewareLayer.enabled, true);
  output.middlewareLayer.global = normalizeBoolean(output.middlewareLayer.global, true);
  output.middlewareLayer.markAccepted = normalizeBoolean(output.middlewareLayer.markAccepted, true);
  output.middlewareLayer.allowedMethods = normalizeList(output.middlewareLayer.allowedMethods, ['GET', 'HEAD']).map((method) => method.toUpperCase());
  output.manifest.maxRoutes = positiveInteger(output.manifest.maxRoutes, 10_000, 1, 100_000);
  output.manifest.maxAssets = positiveInteger(output.manifest.maxAssets, 10_000, 1, 100_000);
  output.manifest.strict = normalizeBoolean(output.manifest.strict, false);
  for (const [key, fallback] of Object.entries(DEFAULTS.limits)) output.limits[key] = positiveInteger(output.limits[key], fallback, 1, 64 * 1024 * 1024);

  output.authoring.enabled = normalizeBoolean(output.authoring.enabled, true);
  output.authoring.exposeOrigins = normalizeBoolean(output.authoring.exposeOrigins, false);
  output.authoring.freezeOnBoot = normalizeBoolean(output.authoring.freezeOnBoot, false);
  output.authoring.defaultApplication = normalizeNonEmpty(output.authoring.defaultApplication, 'default');
  output.authoring.defaultShell = normalizeNonEmpty(output.authoring.defaultShell, 'default');
  output.authoring.viewRoot = normalizeNonEmpty(output.authoring.viewRoot, 'sdspa.pages');
  output.authoring.applications = Array.isArray(output.authoring.applications) ? output.authoring.applications.slice(0, 256) : [];
  output.authoring.shells = Array.isArray(output.authoring.shells) ? output.authoring.shells.slice(0, 1_024) : [];
  output.authoring.pages = Array.isArray(output.authoring.pages) ? output.authoring.pages.slice(0, 50_000) : [];
  output.authoring.discovery.enabled = normalizeBoolean(output.authoring.discovery.enabled, true);
  output.authoring.discovery.maxFiles = positiveInteger(output.authoring.discovery.maxFiles, 10_000, 1, 100_000);
  output.authoring.manifest.enabled = normalizeBoolean(output.authoring.manifest.enabled, true);
  output.authoring.manifest.required = normalizeBoolean(output.authoring.manifest.required, false);
  output.authoring.manifest.path = normalizeNonEmpty(output.authoring.manifest.path, 'storage/framework/sdspa/application-manifest.json');
  output.authoring.limits.maxApplications = positiveInteger(output.authoring.limits.maxApplications, 256, 1, 10_000);
  output.authoring.limits.maxShells = positiveInteger(output.authoring.limits.maxShells, 1_024, 1, 10_000);
  output.authoring.limits.maxPages = positiveInteger(output.authoring.limits.maxPages, 50_000, 1, 100_000);

  output.experience.feedback.enabled = normalizeBoolean(output.experience.feedback.enabled, true);
  output.experience.feedback.delayMs = normalizeDuration(output.experience.feedback.delayMs, 120);
  output.experience.feedback.minimumVisibleMs = normalizeDuration(output.experience.feedback.minimumVisibleMs, 180);
  output.experience.feedback.announce = normalizeBoolean(output.experience.feedback.announce, true);
  output.experience.feedback.errorUi = normalizeBoolean(output.experience.feedback.errorUi, true);
  output.experience.feedback.progressSelector = normalizeNonEmpty(output.experience.feedback.progressSelector, '#rn-sdspa-progress,[data-rn-sdspa-progress]');
  output.experience.duplicateWindowMs = normalizeDuration(output.experience.duplicateWindowMs, 750);
  output.experience.dirtyForms.enabled = normalizeBoolean(output.experience.dirtyForms.enabled, true);
  output.experience.dirtyForms.message = normalizeNonEmpty(output.experience.dirtyForms.message, 'You have unsaved changes. Leave this page?');

  output.compatibility = { ...output.compatibility, name: compatibility.name, profile: compatibility.name };
  return output;
}

function normalizeBoundedCache(target, defaults) {
  target.maxEntries = positiveInteger(target.maxEntries, defaults.maxEntries, 1, 10_000);
  target.maxBytes = positiveInteger(target.maxBytes, defaults.maxBytes, 1024, 1024 * 1024 * 1024);
  target.ttlMs = normalizeDuration(target.ttlMs, defaults.ttlMs);
}

function normalizeSelector(value, fallback, name) {
  const text = String(value || fallback).trim();
  if (!text || text.length > 1024 || /[\0\r\n]/.test(text)) throw new SdspaConfigurationError(`Invalid SDSPA ${name} selector.`, { code: 'SDSPA_SELECTOR_INVALID', details: { name } });
  return text;
}
function normalizeNonEmpty(value, fallback) { const text = String(value ?? '').trim(); return text || fallback; }
function normalizePath(value, fallback) { const text = String(value || fallback).trim(); return text.startsWith('/') ? text.replace(/\/+$/, '') || '/' : fallback; }
function normalizeMetricPrefix(value) { const text = String(value || 'rawnode_sdspa').trim(); return /^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(text) ? text : 'rawnode_sdspa'; }
function cloneValue(value) { return JSON.parse(JSON.stringify(value)); }
function deepMerge(...values) {
  const output = Object.create(null);
  for (const value of values) {
    if (!isPlainObject(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) continue;
      output[key] = isPlainObject(child) ? deepMerge(isPlainObject(output[key]) ? output[key] : {}, child) : Array.isArray(child) ? child.slice() : child;
    }
  }
  return output;
}

export default SdspaConfiguration;
