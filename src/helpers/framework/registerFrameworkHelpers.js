'use strict';

import {
  value,
  tap,
  blank,
  filled,
  optional,
  rescue,
} from '../primitives/value.js';
import {
  dataGet,
  dataSet,
  dataHas,
  dataForget,
  deepMerge,
  cloneData,
} from '../primitives/object.js';
import {
  arrayWrap,
  arrayFirst,
  arrayLast,
  unique,
  groupBy,
  keyBy,
  chunk,
  flatten,
} from '../primitives/array.js';
import {
  slug,
  camel,
  snake,
  kebab,
  headline,
  studly,
  limit,
  mask,
  randomString,
} from '../primitives/string.js';
import { clamp, between, normalizeNumber, percentage } from '../primitives/number.js';
import { now, unix, isExpired } from '../primitives/time.js';
import { bytes, parseBytes, formatBytes } from '../primitives/bytes.js';
import { duration } from '../fluent/Duration.js';
import { urlJoin, withQuery, normalizePath } from '../primitives/url.js';
import { sleep, timeout, retry, defer, onceAsync } from '../primitives/async.js';
import {
  mapConcurrent,
  eachConcurrent,
  filterConcurrent,
  cooperativeForEach,
  yieldToEventLoop,
} from '../primitives/concurrency.js';
import { redact, safeJson, timingSafeStringEqual } from '../primitives/security.js';
import { stableStringify, safeResolve } from '../support/safe.js';
import { str, seq, asyncSeq, pathValue } from '../fluent/index.js';
import {
  HelperCapabilityUnavailableError,
  HelperContextUnavailableError,
} from '../errors/HelperError.js';

const PURE_TARGETS = Object.freeze(['server', 'view', 'browser', 'worker', 'console']);
const SERVER_TARGETS = Object.freeze(['server', 'console']);
const SERVER_VIEW_TARGETS = Object.freeze(['server', 'view', 'console']);

/**
 * Register RawNode's canonical built-in helper surface.
 *
 * The definitions remain metadata-rich, while each hot-path implementation is a
 * direct function reference. Domain modules can add deeper helpers through the
 * `helper.contributor` container tag without making this package depend on them.
 */
export function registerFrameworkHelpers(runtime, options = {}) {
  const owner = options.owner || 'rawnode-helpers';
  const version = options.version || '1.0.0';
  const definitions = [];

  const pure = (name, implementation, metadata = {}) => definitions.push({
    name,
    owner,
    version,
    kind: metadata.kind || 'pure',
    scope: 'global',
    targets: metadata.targets || PURE_TARGETS,
    sideEffects: metadata.sideEffects || ['none'],
    hotPath: metadata.hotPath !== false,
    contextRequired: false,
    async: metadata.async === true,
    sensitive: metadata.sensitive === true,
    retrySafe: metadata.retrySafe === true,
    idempotent: metadata.idempotent === true,
    cachePolicy: metadata.cachePolicy || 'none',
    cacheKey: metadata.cacheKey || null,
    aliases: metadata.aliases || [],
    dependencies: metadata.dependencies || [],
    tags: ['builtin', 'pure', ...(metadata.tags || [])],
    description: metadata.description || '',
    metadata: metadata.metadata || {},
    handler: (_execution, ...args) => implementation(...args),
  });

  const contextual = (name, implementation, metadata = {}) => definitions.push({
    name,
    owner: metadata.owner || owner,
    version: metadata.version || version,
    kind: metadata.kind || 'contextual',
    scope: metadata.scope || 'invocation',
    targets: metadata.targets || SERVER_VIEW_TARGETS,
    sideEffects: metadata.sideEffects || ['none'],
    hotPath: metadata.hotPath === true,
    contextRequired: metadata.contextRequired !== false,
    async: metadata.async === true,
    aliases: metadata.aliases || [],
    capabilities: metadata.capabilities || [],
    optionalCapabilities: metadata.optionalCapabilities || [],
    dependencies: metadata.dependencies || [],
    tags: ['builtin', 'framework', ...(metadata.tags || [])],
    sensitive: metadata.sensitive === true,
    retrySafe: metadata.retrySafe === true,
    idempotent: metadata.idempotent === true,
    cachePolicy: metadata.cachePolicy || 'none',
    cacheKey: metadata.cacheKey || null,
    description: metadata.description || '',
    metadata: metadata.metadata || {},
    handler: implementation,
  });

  // Values and data paths.
  pure('value', value, { description: 'Resolve a value or lazy callback.' });
  pure('tap', tap, { description: 'Inspect a value and return the original value.' });
  pure('blank', blank, { description: 'Determine whether a value is semantically blank.' });
  pure('filled', filled, { description: 'Determine whether a value is semantically filled.' });
  pure('optional', optional, { description: 'Safely transform an optional value.' });
  pure('rescue', rescue, { description: 'Execute a callback and recover with a fallback.' });
  pure('dataGet', dataGet, { aliases: ['data.get'], description: 'Read a bounded, prototype-safe dotted data path.' });
  pure('dataSet', dataSet, { aliases: ['data.set'], description: 'Set a bounded, prototype-safe dotted data path.' });
  pure('dataHas', dataHas, { aliases: ['data.has'], description: 'Test a bounded dotted data path.' });
  pure('dataForget', dataForget, { aliases: ['data.forget'], description: 'Delete a bounded dotted data path.' });
  pure('deepMerge', deepMerge, { description: 'Merge plain data without prototype-pollution keys.' });
  pure('cloneData', cloneData, { description: 'Clone bounded plain application data.' });
  pure('stableStringify', stableStringify, { description: 'Serialize data deterministically.' });
  pure('pathValue', pathValue, { kind: 'fluent', description: 'Create an immutable fluent data-path wrapper.' });

  // Collections.
  pure('arrayWrap', arrayWrap);
  pure('arrayFirst', arrayFirst);
  pure('arrayLast', arrayLast);
  pure('unique', unique);
  pure('groupBy', groupBy);
  pure('keyBy', keyBy);
  pure('chunk', chunk);
  pure('flatten', flatten);
  pure('seq', seq, { kind: 'fluent', description: 'Create a lazy synchronous sequence.' });
  pure('asyncSeq', asyncSeq, { kind: 'fluent', description: 'Create a lazy asynchronous sequence.' });

  // Strings.
  pure('str', str, { kind: 'fluent', description: 'Create an immutable fluent string value.' });
  pure('slug', slug);
  pure('camel', camel);
  pure('snake', snake);
  pure('kebab', kebab);
  pure('headline', headline);
  pure('studly', studly);
  pure('limit', limit);
  pure('mask', mask);
  pure('randomString', randomString, {
    targets: PURE_TARGETS,
    sideEffects: ['random'],
    hotPath: false,
    description: 'Generate a cryptographically secure random string.',
  });

  // Numeric, temporal, byte, and URL values.
  pure('clamp', clamp);
  pure('between', between);
  pure('normalizeNumber', normalizeNumber);
  pure('percentage', percentage);
  pure('now', now, { hotPath: true });
  pure('unix', unix, { hotPath: true });
  pure('isExpired', isExpired);
  pure('duration', duration, {
    kind: 'fluent',
    description: 'Create an immutable duration value.',
  });
  pure('bytes', bytes, { kind: 'fluent', description: 'Create an immutable byte-size value.' });
  pure('parseBytes', parseBytes);
  pure('formatBytes', formatBytes);
  pure('urlJoin', urlJoin);
  pure('withQuery', withQuery);
  pure('normalizePath', normalizePath);

  // Explicitly asynchronous helpers. These always return promises.
  pure('sleep', sleep, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('timeout', timeout, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('retry', retry, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('defer', defer, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('onceAsync', onceAsync, { sideEffects: ['memory'], hotPath: false });
  pure('mapConcurrent', mapConcurrent, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('eachConcurrent', eachConcurrent, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('filterConcurrent', filterConcurrent, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('cooperativeForEach', cooperativeForEach, { async: true, sideEffects: ['memory'], hotPath: false });
  pure('yieldToEventLoop', yieldToEventLoop, { async: true, sideEffects: ['memory'], hotPath: false });

  // Security-safe utility surface.
  pure('redact', redact, { targets: SERVER_TARGETS, sensitive: true, hotPath: false });
  pure('safeJson', safeJson, { targets: SERVER_TARGETS, sensitive: true, hotPath: false });
  pure('timingSafeStringEqual', timingSafeStringEqual, { targets: SERVER_TARGETS, hotPath: false });

  // Application and current invocation.
  contextual('app', (execution) => execution.app, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    cachePolicy: 'application',
    description: 'Return the owning RawNode application.',
  });
  contextual('container', (execution) => execution.app?.container || execution.context?.container || execution.app, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    cachePolicy: 'application',
  });
  contextual('context', (execution) => execution.context, {
    scope: 'invocation',
    targets: SERVER_TARGETS,
    description: 'Return the canonical RawNode helper execution context.',
  });
  contextual('resolve', (execution, key) => requireApplicationService(execution, key), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    targets: SERVER_TARGETS,
  });
  contextual('optionalResolve', (execution, key, fallback = null) => resolveApplicationService(execution, key, fallback), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    targets: SERVER_TARGETS,
  });
  contextual('bound', (execution, key) => hasApplicationService(execution, key), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    targets: SERVER_TARGETS,
  });
  contextual('config', configHelper, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['config'],
    description: 'Read canonical application configuration with tenant-aware adapters when available.',
  });
  contextual('env', (_execution, key, fallback = undefined) => process.env[String(key)] ?? fallback, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    targets: SERVER_TARGETS,
    sideEffects: ['process'],
    sensitive: true,
    description: 'Read a process environment value. Prefer config() outside bootstrap.',
  });

  contextual('request', (execution) => requireContextValue(execution, 'request'), {
    scope: 'request',
    tags: ['http'],
  });
  contextual('response', (execution) => requireContextValue(execution, 'response'), {
    scope: 'request',
    tags: ['http'],
  });
  contextual('connection', (execution) => requireContextValue(execution, 'connection'), {
    scope: 'connection',
    targets: SERVER_TARGETS,
    tags: ['realtime'],
  });
  contextual('message', (execution) => requireContextValue(execution, 'message'), {
    scope: 'message',
    targets: SERVER_TARGETS,
    tags: ['realtime'],
  });
  contextual('job', (execution) => requireContextValue(execution, 'job'), {
    scope: 'job',
    targets: SERVER_TARGETS,
    tags: ['queue'],
  });
  contextual('signal', (execution) => execution.context?.signal || null, {
    scope: 'invocation',
    targets: SERVER_TARGETS,
  });
  contextual('deadline', (execution) => execution.context?.deadlineAt || null, {
    scope: 'invocation',
    targets: SERVER_TARGETS,
  });
  contextual('requestId', (execution) => execution.context?.requestId || null, {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('correlationId', (execution) => execution.context?.correlationId || null, {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('traceId', (execution) => execution.context?.traceId || null, {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('tenant', (execution) => execution.context?.tenant ?? execution.context?.tenantId ?? null, {
    scope: 'tenant',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('team', (execution) => execution.context?.teamId ?? null, {
    scope: 'tenant',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('locale', (execution) => execution.context?.locale || configHelper(execution, 'app.locale', 'en'), {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('timezone', (execution) => execution.context?.timezone || configHelper(execution, 'app.timezone', 'UTC'), {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });

  // Identity and authorization are intentionally thin adapters. Auth/Access
  // modules remain the behavior owners.
  contextual('principal', (execution) => execution.context?.principal ?? execution.context?.user ?? null, {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('user', (execution) => execution.context?.user ?? execution.context?.principal ?? null, {
    scope: 'invocation',
    targets: SERVER_VIEW_TARGETS,
  });
  contextual('auth', authHelper, {
    kind: 'service',
    scope: 'invocation',
    optionalCapabilities: ['auth', 'auth.manager'],
  });
  contextual('access', (execution) => firstService(execution, ['access', 'gate', 'authorization']), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['access', 'gate'],
  });
  contextual('can', canHelper, {
    kind: 'operation',
    scope: 'invocation',
    async: true,
    sideEffects: ['memory'],
    optionalCapabilities: ['access', 'gate', 'auth'],
  });
  contextual('cannot', async (execution, ...args) => !(await canHelper(execution, ...args)), {
    kind: 'operation',
    scope: 'invocation',
    async: true,
    sideEffects: ['memory'],
    optionalCapabilities: ['access', 'gate', 'auth'],
  });

  // Framework services.
  contextual('logger', (execution) => firstService(execution, ['logger', 'log'], { fallback: console }), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    cachePolicy: 'application',
  });
  contextual('router', routerHelper, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['router', 'routes.http'],
  });
  contextual('route', routeHelper, {
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['router', 'routes.http'],
    description: 'Generate a URL from a named HTTP route.',
  });
  contextual('url', urlHelper, {
    scope: 'application',
    contextRequired: false,
    description: 'Create an application URL from a relative path.',
  });
  contextual('assetUrl', assetUrlHelper, {
    aliases: ['helperAsset'],
    scope: 'application',
    contextRequired: false,
    description: 'Create an asset URL without replacing the existing View asset helper.',
  });
  contextual('session', sessionHelper, {
    kind: 'service',
    scope: 'request',
    optionalCapabilities: ['session', 'session.manager'],
  });
  contextual('csrfToken', csrfTokenHelper, {
    kind: 'operation',
    scope: 'request',
    async: true,
    optionalCapabilities: ['session', 'session.manager'],
  });
  contextual('cache', cacheHelper, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['cache', 'cache.repository', 'cache.manager'],
  });
  contextual('remember', rememberHelper, {
    kind: 'operation',
    scope: 'application',
    contextRequired: false,
    async: true,
    sideEffects: ['memory', 'network'],
    idempotent: true,
    optionalCapabilities: ['cache', 'cache.repository'],
  });
  contextual('db', (execution, name = null) => databaseHelper(execution, name), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    aliases: ['database'],
    optionalCapabilities: ['database', 'db', 'rawmongo'],
  });
  contextual('mongo', (execution, name = null) => databaseHelper(execution, name), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['mongo', 'rawmongo', 'database'],
  });
  contextual('redis', redisHelper, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['redis', 'redis.client'],
  });
  contextual('storage', storageHelper, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['storage', 'filesystem', 'fs'],
  });
  contextual('disk', (execution, name = null) => {
    const storage = storageHelper(execution);
    return name == null ? storage : invokeFirst(storage, ['disk', 'drive', 'store'], [name], storage);
  }, {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['storage', 'filesystem'],
  });
  contextual('viewEngine', (execution) => firstService(execution, ['view', 'view.engine']), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['view'],
  });
  contextual('view', viewHelper, {
    kind: 'operation',
    scope: 'invocation',
    contextRequired: false,
    async: true,
    sideEffects: ['filesystem', 'memory'],
    optionalCapabilities: ['view'],
  });
  contextual('events', (execution) => firstService(execution, ['events', 'event.dispatcher', 'event.bus']), {
    kind: 'service',
    scope: 'application',
    contextRequired: false,
    optionalCapabilities: ['events'],
  });
  contextual('dispatch', dispatchHelper, {
    kind: 'operation',
    scope: 'invocation',
    contextRequired: false,
    async: true,
    sideEffects: ['memory', 'network'],
    optionalCapabilities: ['events'],
  });
  contextual('security', (execution) => firstService(execution, ['security', 'security.manager']), {
    kind: 'service',
    scope: 'invocation',
    contextRequired: false,
    optionalCapabilities: ['security'],
  });

  runtime.registerMany(definitions, options.registration || {});
  return Object.freeze(definitions.map((definition) => definition.name));
}


function requireContextValue(execution, key) {
  const value = execution.context?.[key];
  if (value == null) {
    throw new HelperContextUnavailableError(execution.definition.name, {
      owner: execution.definition.owner,
      details: { requiredContextValue: key, protocol: execution.context?.protocol || null },
    });
  }
  return value;
}

function resolveApplicationService(execution, key, fallback = null) {
  const contextValue = execution.context?.service?.(key, undefined);
  if (contextValue !== undefined && contextValue !== null) return contextValue;
  return safeResolve(execution.app, key, fallback);
}

function requireApplicationService(execution, key) {
  const value = resolveApplicationService(execution, key, null);
  if (value == null) {
    throw new HelperCapabilityUnavailableError(execution.definition.name, key, {
      owner: execution.definition.owner,
    });
  }
  return value;
}

function hasApplicationService(execution, key) {
  try {
    return execution.context?.hasService?.(key) === true
      || execution.app?.bound?.(key) === true
      || execution.app?.has?.(key) === true
      || execution.app?.container?.bound?.(key) === true
      || execution.app?.container?.has?.(key) === true;
  } catch {
    return false;
  }
}

function firstService(execution, keys, options = {}) {
  for (const key of keys) {
    const value = resolveApplicationService(execution, key, null);
    if (value != null) return value;
  }
  if (Object.hasOwn(options, 'fallback')) return options.fallback;
  throw new HelperCapabilityUnavailableError(execution.definition.name, keys.join('|'), {
    owner: execution.definition.owner,
    details: { acceptedBindings: keys },
  });
}

function configHelper(execution, key = null, fallback = undefined) {
  const config = firstService(execution, ['config', 'configuration'], { fallback: null });
  if (!config) return key == null ? null : fallback;
  let scoped = config;
  const tenantId = execution.context?.tenantId;
  if (tenantId != null) {
    for (const method of ['forTenant', 'tenant', 'scope']) {
      try {
        if (typeof config?.[method] === 'function') {
          const selected = config[method](tenantId);
          if (selected) scoped = selected;
          break;
        }
      } catch {}
    }
  }
  if (key == null || key === '') return scoped;
  try {
    if (typeof scoped.get === 'function') {
      const result = scoped.get(String(key));
      return result === undefined ? fallback : result;
    }
  } catch {}
  return dataGet(scoped, String(key), fallback);
}

function authHelper(execution, guard = null) {
  const manager = firstService(execution, ['auth', 'auth.manager']);
  if (guard == null) return manager;
  if (typeof manager.guard === 'function') {
    return manager.guard(guard, {
      request: execution.context?.request,
      req: execution.context?.request,
      response: execution.context?.response,
      res: execution.context?.response,
      connection: execution.context?.connection,
      message: execution.context?.message,
      session: execution.context?.request?.session,
      context: execution.context,
    });
  }
  return manager;
}

async function canHelper(execution, ability, subject = null, options = {}) {
  const principal = options.principal ?? execution.context?.principal ?? execution.context?.user ?? null;
  const access = firstService(execution, ['access', 'gate', 'authorization'], { fallback: null });
  if (access) {
    if (typeof access.can === 'function') return (await access.can(principal, ability, subject, options)) === true;
    if (typeof access.allows === 'function') return (await access.allows(principal, ability, subject, options)) === true;
    if (typeof access.check === 'function') return (await access.check(principal, ability, subject, options)) === true;
    if (typeof access.forUser === 'function') {
      const scoped = access.forUser(principal);
      if (typeof scoped?.allows === 'function') return (await scoped.allows(ability, subject, options)) === true;
      if (typeof scoped?.can === 'function') return (await scoped.can(ability, subject, options)) === true;
    }
  }
  const auth = firstService(execution, ['auth', 'auth.manager'], { fallback: null });
  const gate = auth?.gate?.() || auth?.accessGate || null;
  if (typeof gate?.allows === 'function') return (await gate.allows(ability, principal, subject, options)) === true;
  if (typeof gate?.can === 'function') return (await gate.can(principal, ability, subject, options)) === true;
  throw new HelperCapabilityUnavailableError(execution.definition.name, 'access|gate', {
    owner: execution.definition.owner,
  });
}

function routerHelper(execution) {
  const candidate = firstService(execution, ['router', 'routes.http', 'router.http', 'routes'], { fallback: null });
  if (!candidate) {
    throw new HelperCapabilityUnavailableError(execution.definition.name, 'router|routes.http', {
      owner: execution.definition.owner,
    });
  }
  return candidate.httpRouter || candidate.router || candidate;
}

function routeHelper(execution, name, params = Object.create(null), query = null) {
  const router = routerHelper(execution);
  for (const method of ['route', 'url', 'urlFor', 'generate']) {
    if (typeof router?.[method] !== 'function') continue;
    const value = router[method](String(name), params || Object.create(null), query);
    if (value !== undefined && value !== null) return value;
  }
  throw new HelperCapabilityUnavailableError(execution.definition.name, 'router.route', {
    owner: execution.definition.owner,
    details: { route: String(name) },
  });
}

function urlHelper(execution, value = '/', query = null) {
  const base = configHelper(execution, 'app.url', '') || configHelper(execution, 'url', '') || '';
  const output = base ? urlJoin(base, value) : normalizePath(value || '/');
  return query ? withQuery(output, query) : output;
}

function assetUrlHelper(execution, value = '', options = {}) {
  const base = options.base
    || configHelper(execution, 'view.assets.url', null)
    || configHelper(execution, 'app.assetUrl', null)
    || configHelper(execution, 'app.url', '');
  const prefix = options.prefix || configHelper(execution, 'view.assets.prefix', '/assets');
  const path = String(value || '').startsWith('/') ? String(value) : urlJoin(prefix, value);
  let output = base ? urlJoin(base, path) : normalizePath(path);
  if (options.version) output = withQuery(output, { v: options.version });
  return output;
}

function sessionHelper(execution) {
  const direct = execution.context?.request?.session
    || execution.context?.connection?.session
    || execution.context?.message?.session;
  return direct || firstService(execution, ['session', 'session.manager'], { fallback: null });
}

async function csrfTokenHelper(execution, options = {}) {
  const request = execution.context?.request;
  for (const candidate of [
    request?.csrfToken,
    request?.csrf?.token,
    request?.session?.csrfToken,
    request?.session?.csrf?.token,
  ]) {
    if (typeof candidate === 'function') return await candidate.call(request?.session || request, options);
    if (typeof candidate === 'string' && candidate) return candidate;
  }
  const session = sessionHelper(execution);
  for (const method of ['csrfToken', 'token', 'csrf']) {
    if (typeof session?.[method] === 'function') return await session[method](options);
  }
  return null;
}

function cacheHelper(execution, store = null) {
  const service = firstService(execution, ['cache.repository', 'cache', 'cache.manager']);
  if (store == null) {
    if (typeof service.store === 'function' && service.constructor?.name?.includes('Manager')) return service.store();
    return service;
  }
  return typeof service.store === 'function' ? service.store(store) : service;
}

async function rememberHelper(execution, key, ttl, producer, options = {}) {
  if (typeof ttl === 'function') {
    options = producer || {};
    producer = ttl;
    ttl = options.ttl;
  }
  if (typeof producer !== 'function') throw new TypeError('remember() requires a producer callback.');
  const repository = cacheHelper(execution, options.store || null);
  if (typeof repository.remember === 'function') {
    return await repository.remember(key, ttl, (context) => producer({
      ...context,
      signal: options.signal || execution.signal,
      helperContext: execution.context,
    }), options);
  }
  if (typeof repository.getOrSet === 'function') return await repository.getOrSet(key, producer, { ...options, ttl });
  const existing = await repository.get?.(key);
  if (existing !== undefined && existing !== null) return existing;
  const value = await producer({ signal: options.signal || execution.signal, helperContext: execution.context });
  await repository.set?.(key, value, ttl, options);
  return value;
}

function databaseHelper(execution, name = null) {
  const database = firstService(execution, ['database', 'db', 'rawmongo', 'mongo']);
  if (name == null) return database;
  return invokeFirst(database, ['connection', 'use', 'database', 'db'], [name], database);
}

function redisHelper(execution, name = null) {
  const redis = firstService(execution, ['redis', 'redis.client', 'cache.redis']);
  if (name == null) return redis;
  return invokeFirst(redis, ['connection', 'client', 'use'], [name], redis);
}

function storageHelper(execution, name = null) {
  const storage = firstService(execution, ['storage', 'filesystem', 'fs', 'rnfs']);
  if (name == null) return storage;
  return invokeFirst(storage, ['disk', 'drive', 'store'], [name], storage);
}

async function viewHelper(execution, name = null, data = {}, options = {}) {
  const view = firstService(execution, ['view', 'view.engine']);
  if (name == null) return view;
  if (typeof view.render === 'function') return await view.render(name, data, options);
  if (typeof view.make === 'function') return await view.make(name, data, options);
  if (typeof view === 'function') return await view(name, data, options);
  throw new HelperCapabilityUnavailableError(execution.definition.name, 'view.render', {
    owner: execution.definition.owner,
  });
}

async function dispatchHelper(execution, event, payload = {}, options = {}) {
  const events = firstService(execution, ['events', 'event.dispatcher', 'event.bus']);
  if (typeof events.dispatch === 'function') return await events.dispatch(event, payload, options);
  if (typeof events.emitAsync === 'function') return await events.emitAsync(event, payload, options);
  if (typeof events.emit === 'function') return events.emit(event, payload, options);
  throw new HelperCapabilityUnavailableError(execution.definition.name, 'events.dispatch', {
    owner: execution.definition.owner,
  });
}

function invokeFirst(target, methods, args, fallback = null) {
  for (const method of methods) {
    if (typeof target?.[method] === 'function') return target[method](...args);
  }
  return fallback;
}

export default registerFrameworkHelpers;
