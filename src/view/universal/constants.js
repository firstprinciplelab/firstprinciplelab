'use strict';

export const UNIVERSAL_VIEW_VERSION = '1.0.0';
export const UNIVERSAL_VIEW_PROTOCOL_VERSION = 1;
export const UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION = 1;
export const UNIVERSAL_VIEW_MANIFEST_VERSION = 'rawnode-universal-view-manifest:v1';

export const UNIVERSAL_HYDRATION_STRATEGIES = Object.freeze([
  'load',
  'idle',
  'visible',
  'interaction',
  'media',
  'manual',
  'never',
]);

export const UNIVERSAL_BROWSER_CAPABILITIES = Object.freeze([
  'reactivity',
  'directives',
  'resources',
  'cache',
  'persistence',
  'cross-tab',
  'offline',
  'mvc',
  'realtime',
  'live',
  'sdspa',
  'editor',
  'islands',
  'companions',
]);

export const UNIVERSAL_DESCRIPTOR_SCRIPT_TYPE = 'application/json';
export const UNIVERSAL_DESCRIPTOR_ATTRIBUTE = 'data-rn-universal-view';
export const UNIVERSAL_STATE_ATTRIBUTE = 'data-rn-universal-state';
export const UNIVERSAL_ROOT_ATTRIBUTE = 'data-rn-view-id';

export const UNIVERSAL_BLOCKED_KEYS = Object.freeze(new Set([
  '__proto__',
  'prototype',
  'constructor',
]));

export const UNIVERSAL_DEFAULT_LIMITS = Object.freeze({
  maxDescriptorBytes: 256 * 1024,
  maxPublicStateBytes: 256 * 1024,
  maxPublicStateDepth: 24,
  maxPublicStateKeys: 4_096,
  maxPublicStateArrayItems: 20_000,
  maxPublicStateStringBytes: 128 * 1024,
  maxCapabilities: 32,
  maxIslands: 256,
  maxCompanions: 64,
  maxResources: 256,
  maxModuleSpecifierBytes: 2_048,
  maxManifestViews: 100_000,
  maxManifestBytes: 64 * 1024 * 1024,
  hydrationTimeoutMs: 15_000,
  islandTimeoutMs: 15_000,
  companionTimeoutMs: 15_000,
});
