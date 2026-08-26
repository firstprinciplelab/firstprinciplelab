'use strict';

import { SdspaClient } from './client/SdspaClient.js';

const KEY = '__RAWNODE_SDSPA__';

export async function bootSdspa(options = {}) {
  const existing = globalThis[KEY];
  if (existing?.client?.started && !existing.client.destroyed) return existing.client;
  if (existing?.promise) return await existing.promise;
  const record = existing && typeof existing === 'object'
    ? existing
    : { version: 3, client: null, promise: null };
  record.promise = (async () => {
    const client = record.client && !record.client.destroyed
      ? record.client
      : await SdspaClient.create(options);
    record.client = client;
    globalThis.RawNode = globalThis.RawNode && typeof globalThis.RawNode === 'object' ? globalThis.RawNode : {};
    globalThis.RawNode.sdspa = client;
    globalThis.rawnode = globalThis.rawnode && typeof globalThis.rawnode === 'object' ? globalThis.rawnode : {};
    globalThis.rawnode.sdspa = client;
    client.__runtime = true;
    globalThis.RawNodeSdspa = client;
    globalThis.rawnodeSdspa = client;
    globalThis.__RAWNODE_SDSPA_OWNER__ = 'rawnode';
    await client.start();
    return client;
  })().finally(() => { record.promise = null; });
  globalThis[KEY] = record;
  return await record.promise;
}

export const startSdspa = bootSdspa;
export function getSdspa() { return globalThis[KEY]?.client || null; }
export async function navigate(url, options = {}) { return await (getSdspa() || await bootSdspa()).navigate(url, options); }
export async function prefetch(url, options = {}) { return await (getSdspa() || await bootSdspa()).prefetch(url, options); }
export async function stopSdspa() { return await getSdspa()?.stop?.(); }
export function status() { return getSdspa()?.snapshot?.() || { started: false, version: 3 }; }

export * from './support/index.js';
export * from './protocol/index.js';
export * from './assets/index.js';
export * from './dom/index.js';
export * from './integrations/index.js';
export * from './experience/index.js';
export * from './client/index.js';

if (typeof document !== 'undefined') {
  const shouldAutoStart = globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.autoStart !== false
    && (document.documentElement?.hasAttribute?.('data-rn-sdspa')
      || document.getElementById('__RAWNODE_SDSPA_INITIAL_PAGE__')
      || document.currentScript?.dataset?.rnSdspaRuntime === '1');
  if (shouldAutoStart) queueMicrotask(() => bootSdspa().catch((error) => {
    document.dispatchEvent(new CustomEvent('sdspa:boot:error', { detail: { error } }));
    if (globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.debug) console.error('[RawNode SDSPA] boot failed', error);
  }));
}

export default Object.freeze({ boot: bootSdspa, start: startSdspa, stop: stopSdspa, get: getSdspa, navigate, prefetch, status });
