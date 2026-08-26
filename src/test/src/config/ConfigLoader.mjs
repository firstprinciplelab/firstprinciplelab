'use strict';

import path from 'node:path';
import { access, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { DEFAULTS, CONFIG_FILES } from './defaults.mjs';
import { parseDuration } from '../internal/duration.mjs';
import { ConfigurationError } from '../runtime/errors.mjs';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const REPORTERS = new Set(['spec', 'pretty', 'default', 'dot', 'tap', 'json', 'ndjson', 'junit', 'html', 'summary', 'silent']);
const ISOLATION = new Set(['file']);
const BAIL_MODES = new Set(['queued', 'all']);
const LEAK_MODES = new Set(['off', 'warn', 'fail']);
const NON_BLOCKING_MODES = new Set(['off', 'audit', 'warn', 'enforce', 'framework-only', 'all']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function clone(value, seen = new WeakMap(), depth = 0, limits = {}) {
  if (depth > (limits.maxDepth ?? 32)) throw new ConfigurationError('Configuration nesting exceeds the safety limit.');
  if (Array.isArray(value)) {
    if (seen.has(value)) return seen.get(value);
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(clone(item, seen, depth + 1, limits));
    return output;
  }
  if (!isPlainObject(value)) return value;
  if (seen.has(value)) return seen.get(value);
  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    limits.keys = (limits.keys || 0) + 1;
    if (limits.keys > (limits.maxKeys ?? 10_000)) throw new ConfigurationError('Configuration contains too many keys.');
    output[key] = clone(item, seen, depth + 1, limits);
  }
  return output;
}

function merge(target, ...sources) {
  const output = isPlainObject(target) ? target : Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) output[key] = merge(isPlainObject(output[key]) ? output[key] : Object.create(null), value);
      else output[key] = clone(value);
    }
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

function normalizeArray(value, fallback = []) {
  if (value == null || value === false) return Array.from(fallback);
  return (Array.isArray(value) ? value : [value]).map((item) => String(item).trim()).filter(Boolean);
}

function normalizeReporters(value, fallback = ['spec']) {
  if (value == null || value === false) return Array.from(fallback);
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => {
    if (typeof item === 'string') return item.trim();
    if (!isPlainObject(item)) return item;
    const name = String(item.name ?? item.reporter ?? '').trim();
    return {
      name,
      options: isPlainObject(item.options) ? clone(item.options) : Object.create(null),
    };
  }).filter((item) => typeof item === 'string' ? item.length > 0 : item != null);
}

function reporterName(descriptor) {
  return typeof descriptor === 'string' ? descriptor : descriptor?.name;
}

function normalizeBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(text)) return false;
  return fallback;
}

function normalizeInteger(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  return integer >= min && integer <= max ? integer : fallback;
}

function normalizeLegacyNonBlocking(value) {
  if (value == null || value === '') return undefined;

  if (value === true) return { mode: 'enforce' };
  if (value === false) return { mode: 'off' };

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return undefined;

    const aliases = {
      '1': 'enforce',
      true: 'enforce',
      yes: 'enforce',
      on: 'enforce',
      enabled: 'enforce',
      '0': 'off',
      false: 'off',
      no: 'off',
      disabled: 'off',
    };

    return { mode: aliases[normalized] || normalized };
  }

  if (isPlainObject(value)) {
    const output = clone(value);
    if (output.mode == null || output.mode === '') {
      delete output.mode;
    } else if (output.mode === true) {
      output.mode = 'enforce';
    } else if (output.mode === false) {
      output.mode = 'off';
    } else {
      output.mode = String(output.mode).trim().toLowerCase();
    }
    return output;
  }

  throw new ConfigurationError(
    'strictNonBlocking must be a mode string, boolean, or configuration object.',
    { details: { receivedType: typeof value } },
  );
}

function normalizeLegacy(input) {
  const user = clone(input || {});
  if (user.testDir && !user.roots) user.roots = [user.testDir];
  if (user.filePatterns && !user.include) {
    user.include = user.filePatterns.map((value) => value instanceof RegExp ? `**/*${value.source.replace(/^\\\.|\$\/?.*$/g, '')}` : String(value));
  }
  if (user.timeout != null && !user.timeouts) user.timeouts = { test: user.timeout };
  if (typeof user.retries === 'number') user.retries = { tests: user.retries, files: 0 };
  if (user.reporter && !user.reporters) user.reporters = [user.reporter];
  if (user.coverageThreshold != null) {
    user.coverage ||= {};
    user.coverage.thresholds ||= { lines: Number(user.coverageThreshold) || 0 };
  }
  if (Object.prototype.hasOwnProperty.call(user, 'strictNonBlocking')) {
    const normalized = normalizeLegacyNonBlocking(user.strictNonBlocking);
    if (normalized === undefined) delete user.strictNonBlocking;
    else user.strictNonBlocking = normalized;
  }
  if (user.failOnRealNetwork === true) {
    user.strictNonBlocking ||= {};
    user.strictNonBlocking.realNetwork = true;
  }
  return user;
}

function normalize(configuration, cwd, sourcePath, diagnostics) {
  const cfg = merge(Object.create(null), DEFAULTS, normalizeLegacy(configuration));
  cfg.rootDir = path.resolve(cwd, cfg.rootDir || '.');
  cfg.roots = normalizeArray(cfg.roots, ['.']);
  cfg.include = normalizeArray(cfg.include, DEFAULTS.include);
  cfg.exclude = normalizeArray(cfg.exclude, DEFAULTS.exclude);
  cfg.setupFiles = normalizeArray(cfg.setupFiles);
  cfg.plugins = Array.isArray(cfg.plugins) ? cfg.plugins : [];
  cfg.projects = Array.isArray(cfg.projects) ? cfg.projects : [];
  cfg.reporters = normalizeReporters(cfg.reporters || cfg.reporter, ['spec']);
  cfg.filters.tags = normalizeArray(cfg.filters.tags);
  cfg.filters.excludeTags = normalizeArray(cfg.filters.excludeTags);
  cfg.filters.files = normalizeArray(cfg.filters.files);
  cfg.filters.related = normalizeArray(cfg.filters.related);
  cfg.coverage.include = normalizeArray(cfg.coverage.include, DEFAULTS.coverage.include);
  cfg.coverage.exclude = normalizeArray(cfg.coverage.exclude, DEFAULTS.coverage.exclude);
  cfg.coverage.reporters = normalizeArray(cfg.coverage.reporters, DEFAULTS.coverage.reporters);
  cfg.resources.ignoredTypes = normalizeArray(cfg.resources.ignoredTypes, DEFAULTS.resources.ignoredTypes);
  cfg.security.redact = normalizeArray(cfg.security.redact, DEFAULTS.security.redact);
  cfg.security.envAllowlist = cfg.security.envAllowlist == null ? null : normalizeArray(cfg.security.envAllowlist);
  cfg.outputDir = path.resolve(cfg.rootDir, cfg.outputDir || DEFAULTS.outputDir);
  cfg.coverage.outputDir = path.resolve(cfg.rootDir, cfg.coverage.outputDir || DEFAULTS.coverage.outputDir);
  cfg.cache.directory = path.resolve(cfg.rootDir, cfg.cache.directory || DEFAULTS.cache.directory);
  cfg.timeouts.test = parseDuration(cfg.timeouts.test, DEFAULTS.timeouts.test, { min: 0 });
  cfg.timeouts.hook = parseDuration(cfg.timeouts.hook, DEFAULTS.timeouts.hook, { min: 0 });
  cfg.timeouts.fixture = parseDuration(cfg.timeouts.fixture, DEFAULTS.timeouts.fixture, { min: 0 });
  cfg.timeouts.file = parseDuration(cfg.timeouts.file, DEFAULTS.timeouts.file, { min: 0 });
  cfg.timeouts.shutdown = parseDuration(cfg.timeouts.shutdown, DEFAULTS.timeouts.shutdown, { min: 0 });
  cfg.worker.hardTimeoutMs = parseDuration(cfg.worker.hardTimeoutMs, 0, { min: 0 });
  cfg.worker.cleanupGraceMs = parseDuration(cfg.worker.cleanupGraceMs, 250, { min: 0 });
  cfg.worker.maxOldGenerationSizeMb = normalizeInteger(cfg.worker.maxOldGenerationSizeMb, 512, { min: 16, max: 1_048_576 });
  cfg.worker.maxYoungGenerationSizeMb = normalizeInteger(cfg.worker.maxYoungGenerationSizeMb, 64, { min: 1, max: 1_048_576 });
  cfg.worker.stackSizeMb = normalizeInteger(cfg.worker.stackSizeMb, 8, { min: 1, max: 1024 });
  cfg.worker.maxOutputBytes = normalizeInteger(cfg.worker.maxOutputBytes, 2 * 1024 * 1024, { min: 1024 });
  cfg.worker.maxMessageBytes = normalizeInteger(cfg.worker.maxMessageBytes, 8 * 1024 * 1024, { min: 1024 });
  cfg.worker.infrastructureRetries = normalizeInteger(cfg.worker.infrastructureRetries, 1, { min: 0, max: 100 });
  cfg.security.maxTestNameBytes = normalizeInteger(cfg.security.maxTestNameBytes, 16 * 1024, { min: 1 });
  cfg.security.maxAttachmentBytes = normalizeInteger(cfg.security.maxAttachmentBytes, 8 * 1024 * 1024, { min: 1 });
  cfg.security.maxSnapshotBytes = normalizeInteger(cfg.security.maxSnapshotBytes, 16 * 1024 * 1024, { min: 1 });
  cfg.retries.tests = normalizeInteger(cfg.retries.tests, 0, { min: 0, max: 100 });
  cfg.retries.files = normalizeInteger(cfg.retries.files, 0, { min: 0, max: 20 });
  cfg.retries.delayMs = parseDuration(cfg.retries.delayMs, 0, { min: 0 });
  cfg.retries.backoff = Math.max(1, Number(cfg.retries.backoff) || 1);
  cfg.retries.maxDelayMs = parseDuration(cfg.retries.maxDelayMs, 30_000, { min: 0 });
  cfg.testConcurrency = normalizeInteger(cfg.testConcurrency, 1, { min: 1, max: 1024 });
  cfg.watch.debounceMs = parseDuration(cfg.watch.debounceMs, 75, { min: 0 });
  cfg.watch.pollingIntervalMs = parseDuration(cfg.watch.pollingIntervalMs, 500, { min: 25 });
  cfg.seed = cfg.seed === 'auto' || cfg.seed == null ? `${Date.now()}-${process.pid}` : String(cfg.seed);
  cfg.shuffle = normalizeBool(cfg.shuffle, true);
  cfg.bail = normalizeBool(cfg.bail, false);
  cfg.failOnFlaky = normalizeBool(cfg.failOnFlaky, false);
  cfg.coverage.enabled = normalizeBool(cfg.coverage.enabled, false);
  cfg.snapshots.update = normalizeBool(cfg.snapshots.update, false);
  cfg.snapshots.prune = normalizeBool(cfg.snapshots.prune, false);
  cfg.watch.enabled = normalizeBool(cfg.watch.enabled, false);
  cfg.sourcePath = sourcePath || null;
  cfg.diagnostics.records = diagnostics;
  return cfg;
}

function assertEnum(value, set, pathName) {
  if (!set.has(value)) throw new ConfigurationError(`Invalid ${pathName}: ${value}`, { details: { allowed: Array.from(set) } });
}

function validate(cfg) {
  assertEnum(cfg.isolation, ISOLATION, 'isolation mode');
  if (cfg.projects.length) {
    throw new ConfigurationError('Multi-project orchestration is not enabled in result protocol v1. Use one config per CI shard instead of a silently ignored projects array.');
  }
  assertEnum(cfg.bailMode, BAIL_MODES, 'bail mode');
  assertEnum(cfg.resources.detectLeaks, LEAK_MODES, 'resource leak mode');
  assertEnum(cfg.strictNonBlocking.mode, NON_BLOCKING_MODES, 'strictNonBlocking.mode');
  const coverageReporters = new Set(['text', 'json', 'lcov', 'html']);
  for (const reporter of cfg.coverage.reporters) {
    if (!coverageReporters.has(reporter)) throw new ConfigurationError(`Unknown coverage reporter '${reporter}'.`);
  }
  if (!['run', 'file', 'suite', 'test'].includes(cfg.rawnode.scope)) {
    throw new ConfigurationError(`Invalid rawnode.scope: ${cfg.rawnode.scope}`);
  }
  if (typeof cfg.rawnode.application === 'function') {
    throw new ConfigurationError(
      'rawnode.application cannot be an in-memory function in file-isolated mode. '
      + 'Use a module descriptor such as { module: "./test/rawnode-app.mjs", export: "createApplication" }.',
    );
  }
  for (const [name, fixtureDescriptor] of Object.entries(cfg.fixtures || {})) {
    if (typeof fixtureDescriptor === 'function' || typeof fixtureDescriptor?.factory === 'function') {
      throw new ConfigurationError(
        `Configured fixture '${name}' cannot contain an in-memory function in file-isolated mode. `
        + 'Register it in a setup file or use a module descriptor.',
      );
    }
  }
  for (const descriptor of cfg.reporters) {
    const reporter = reporterName(descriptor);
    if (typeof reporter !== 'string' || !reporter) {
      throw new ConfigurationError('Reporter descriptors must be strings or objects shaped as { name, options }.');
    }
    if (!REPORTERS.has(reporter) && !reporter.startsWith('.') && !path.isAbsolute(reporter)) {
      throw new ConfigurationError(`Unknown reporter '${reporter}'. Custom reporters must be explicit relative or absolute paths.`);
    }
    if (typeof descriptor === 'object' && descriptor !== null && !isPlainObject(descriptor.options)) {
      throw new ConfigurationError(`Reporter '${reporter}' options must be a plain object.`);
    }
  }
  if (cfg.concurrency !== 'auto') {
    const concurrency = Number(cfg.concurrency);
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4096) {
      throw new ConfigurationError('concurrency must be "auto" or an integer between 1 and 4096.');
    }
    cfg.concurrency = concurrency;
  }
  if (cfg.shard != null) {
    const match = /^(\d+)\/(\d+)$/.exec(String(cfg.shard));
    if (!match || Number(match[1]) < 1 || Number(match[1]) > Number(match[2])) {
      throw new ConfigurationError('shard must use the form index/total, such as 2/5.');
    }
    cfg.shard = { index: Number(match[1]), total: Number(match[2]) };
  }
  return cfg;
}

async function loadModule(file, cwd) {
  if (file.endsWith('.json')) return JSON.parse(await readFile(file, 'utf8'));
  if (file.endsWith('.cjs')) {
    const require = createRequire(path.join(cwd, '__rawnode_test_config__.cjs'));
    const value = require(file);
    return value?.default ?? value;
  }
  const module = await import(`${pathToFileURL(file).href}?rnt=${Date.now()}`);
  return module.default ?? module.config ?? module;
}

export class ConfigLoader {
  constructor({ cwd = process.cwd(), env = process.env } = {}) {
    this.cwd = path.resolve(cwd);
    this.env = env;
  }

  async load({ config, configFile, overrides = {} } = {}) {
    const diagnostics = [];
    let sourcePath = null;
    let user = config;
    if (user == null) {
      const candidates = configFile ? [path.resolve(this.cwd, configFile)] : CONFIG_FILES.map((name) => path.join(this.cwd, name));
      for (const candidate of candidates) {
        if (!(await exists(candidate))) continue;
        sourcePath = candidate;
        user = await loadModule(candidate, this.cwd);
        if (typeof user === 'function') user = await user({ cwd: this.cwd, env: this.env });
        diagnostics.push({ type: 'config:loaded', file: candidate });
        break;
      }
    }
    const normalized = normalize(merge(Object.create(null), user || {}, overrides || {}), this.cwd, sourcePath, diagnostics);
    validate(normalized);
    return deepFreeze(normalized);
  }
}

export { merge as mergeConfig, normalizeLegacy };