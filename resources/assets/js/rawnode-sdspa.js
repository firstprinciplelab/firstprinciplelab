'use strict';

/**
 * RawNode SDSPA protocol-v3 browser entrypoint.
 *
 * This compatibility entrypoint keeps the established
 * /assets/js/rawnode-sdspa.js URL while delegating navigation to the canonical
 * modular SDSPA client under ./sdspa/. The bridge loads application-provided
 * configuration before importing the client, so the runtime cannot auto-start
 * with stale defaults.
 */

const BRIDGE_KEY = Symbol.for('RawNode.SDSPA.ProtocolV3Bridge');
const existing = globalThis[BRIDGE_KEY];

if (!existing?.promise) {
  const record = {
    state: 'booting',
    startedAt: Date.now(),
    finishedAt: null,
    client: null,
    error: null,
    promise: null,
  };

  globalThis[BRIDGE_KEY] = record;
  record.promise = start(record);
}

export const ready = globalThis[BRIDGE_KEY].promise;
export default ready;

async function start(record) {
  try {
    const config = normalizeConfig(readApplicationConfig());
    globalThis.__RAWNODE_SDSPA_CONFIG__ = config;

    const { bootSdspa } = await import('./sdspa/index.js');
    const client = await bootSdspa(config);

    record.client = client;
    record.state = 'running';
    record.finishedAt = Date.now();

    dispatch('sdspa:bridge:ready', {
      client,
      version: 3,
      config: publicConfig(config),
    });

    return client;
  } catch (error) {
    record.error = error;
    record.state = 'failed';
    record.finishedAt = Date.now();

    dispatch('sdspa:bridge:error', {
      error,
      code: error?.code || 'SDSPA_BRIDGE_BOOT_FAILED',
      message: error?.message || String(error),
    });

    try {
      console.error('[RawNode SDSPA] Protocol-v3 browser boot failed.', error);
    } catch {}

    throw error;
  }
}

function readApplicationConfig() {
  const runtime = readJsonElement('rn-runtime-config');
  const canonical = readJsonElement('__RAWNODE_SDSPA_CONFIG__');
  const legacyGlobal = globalThis.RawNode?.sdspaConfig
    || globalThis.rawnode?.sdspaConfig
    || null;
  const explicitGlobal = globalThis.__RAWNODE_SDSPA_CONFIG__;

  return deepMerge(
    {},
    selectSdspa(runtime),
    selectSdspa(canonical),
    selectSdspa(legacyGlobal),
    selectSdspa(explicitGlobal),
  );
}

function selectSdspa(value) {
  if (!isPlainObject(value)) return {};
  return isPlainObject(value.sdspa) ? value.sdspa : value;
}

function readJsonElement(id) {
  const element = globalThis.document?.getElementById?.(id);
  if (!element?.textContent) return {};
  try {
    const parsed = JSON.parse(element.textContent);
    return isPlainObject(parsed) ? parsed : {};
  } catch (error) {
    dispatch('sdspa:bridge:config-error', {
      id,
      error,
      message: error?.message || String(error),
    });
    return {};
  }
}

function normalizeConfig(input) {
  const source = isPlainObject(input) ? input : {};
  const client = isPlainObject(source.client) ? source.client : {};
  const navigation = isPlainObject(source.navigation) ? source.navigation : {};
  const fetchConfig = isPlainObject(source.fetch) ? source.fetch : {};
  const fallback = isPlainObject(source.fallback) ? source.fallback : {};

  return deepMerge(source, {
    target: string(source.target, '#app'),
    layoutTarget: string(source.layoutTarget, '#rn-layout'),
    client: {
      ...client,
      autoStart: client.autoStart !== false,
      debug: client.debug === true || source.debug === true,
      navigationTimeoutMs: positiveInteger(
        client.navigationTimeoutMs ?? navigation.timeoutMs,
        20_000,
      ),
      fetchCredentials: string(
        client.fetchCredentials ?? fetchConfig.credentials,
        'same-origin',
      ),
    },
    fallback: {
      ...fallback,
      hardReload: fallback.hardReload !== undefined
        ? fallback.hardReload !== false
        : source.fallbackReload !== false,
    },
  });
}

function deepMerge(...values) {
  const output = {};

  for (const value of values) {
    if (!isPlainObject(value)) continue;

    for (const [key, child] of Object.entries(value)) {
      if (isPlainObject(child) && isPlainObject(output[key])) {
        output[key] = deepMerge(output[key], child);
      } else if (Array.isArray(child)) {
        output[key] = [...child];
      } else {
        output[key] = child;
      }
    }
  }

  return output;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function string(value, fallback) {
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function publicConfig(config) {
  return Object.freeze({
    target: config.target,
    layoutTarget: config.layoutTarget,
    client: Object.freeze({
      autoStart: config.client?.autoStart !== false,
      debug: config.client?.debug === true,
      navigationTimeoutMs: config.client?.navigationTimeoutMs || null,
      fetchCredentials: config.client?.fetchCredentials || null,
    }),
    fallback: Object.freeze({
      hardReload: config.fallback?.hardReload !== false,
    }),
  });
}

function dispatch(name, detail) {
  try {
    globalThis.document?.dispatchEvent?.(
      new CustomEvent(name, { detail }),
    );
  } catch {}
}
