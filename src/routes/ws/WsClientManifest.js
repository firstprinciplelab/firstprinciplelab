'use strict';

import { createHash } from 'node:crypto';

export const WS_CLIENT_MANIFEST_SCHEMA_VERSION = 1;

export function createWsClientManifest(routes, options = {}) {
  const includeUnnamed = options.includeUnnamed === true;
  const entries = [];

  for (const route of routes || []) {
    const manifest = typeof route?.manifest === 'function'
      ? route.manifest()
      : route;

    if (!manifest || manifest.protocol !== 'ws') continue;
    if (!['event', 'outbound'].includes(manifest.kind)) continue;
    if (!manifest.name && !includeUnnamed) continue;

    const direction = manifest.direction || (
      manifest.kind === 'outbound'
        ? 'server-to-client'
        : 'client-to-server'
    );
    const namespace = manifest.matcher?.namespace || manifest.namespace || '/';
    const event = manifest.matcher?.event || manifest.event;

    if (!event) continue;

    entries.push({
      name: manifest.name || `${direction}:${namespace}:${event}`,
      direction,
      namespace,
      event,
      ack: normalizeAck(manifest.ack),
      maxPayloadBytes: Math.max(1, Number(manifest.maxPayloadBytes) || 512 * 1024),
      timeoutMs: manifest.timeoutMs == null
        ? null
        : Math.max(1, Math.trunc(Number(manifest.timeoutMs) || 1)),
      parameters: normalizeParameters(manifest.parameters),
      metadata: publicMetadata(manifest.metadata, options.metadataAllowlist),
    });
  }

  entries.sort((left, right) => (
    left.name.localeCompare(right.name) ||
    left.direction.localeCompare(right.direction) ||
    left.namespace.localeCompare(right.namespace) ||
    left.event.localeCompare(right.event)
  ));

  const canonical = {
    schemaVersion: WS_CLIENT_MANIFEST_SCHEMA_VERSION,
    protocol: 'ws',
    routes: entries,
  };
  const fingerprint = createHash('sha256')
    .update(stableStringify(canonical))
    .digest('hex');

  return Object.freeze({
    ...canonical,
    fingerprint,
  });
}

export function renderWsClientManifest(manifest, options = {}) {
  const format = String(options.format || 'json').toLowerCase();
  const pretty = options.pretty !== false;
  const serialized = JSON.stringify(manifest, null, pretty ? 2 : 0);

  if (format === 'esm' || format === 'module' || format === 'js') {
    return [
      "'use strict';",
      '',
      `export default Object.freeze(${serialized});`,
      '',
    ].join('\n');
  }

  return `${serialized}\n`;
}

function normalizeAck(value) {
  const source = value && typeof value === 'object'
    ? value
    : Object.create(null);
  const mode = ['none', 'optional', 'required'].includes(source.mode)
    ? source.mode
    : 'optional';

  return {
    mode,
    timeoutMs: Math.max(1, Math.trunc(Number(source.timeoutMs) || 5_000)),
  };
}

function normalizeParameters(value) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((entry) => entry && typeof entry === 'object' && entry.name)
    .map((entry) => ({
      name: String(entry.name),
      wildcard: entry.wildcard === true,
    }));
}

function publicMetadata(value, allowlist = []) {
  if (!value || typeof value !== 'object') return {};

  const allowed = new Set(
    Array.isArray(allowlist)
      ? allowlist.map(String)
      : [],
  );
  const output = {};

  for (const [key, item] of Object.entries(value)) {
    if (!allowed.has(key)) continue;
    if (item == null || ['string', 'number', 'boolean'].includes(typeof item)) {
      output[key] = item;
    }
  }

  return output;
}

function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;

  const output = {};
  for (const key of Object.keys(value).sort()) {
    output[key] = sortValue(value[key]);
  }
  return output;
}

export default createWsClientManifest;


