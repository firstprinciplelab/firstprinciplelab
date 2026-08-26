'use strict';

import { RawMongoConfigurationError } from '../errors.js';

const MODES = new Set(['primary', 'primaryPreferred', 'secondary', 'secondaryPreferred', 'nearest']);

export function normalizeReadPreference(value) {
  if (!value) return Object.freeze({ mode: 'primary', tags: Object.freeze([]), maxStalenessSeconds: null, hedge: null });
  if (typeof value === 'string') value = { mode: value };
  const mode = String(value.mode || 'primary');
  if (!MODES.has(mode)) throw new RawMongoConfigurationError(`Unsupported MongoDB read preference '${mode}'.`);
  const rawTags = value.tags ?? value.tagSets ?? [];
  const tags = Array.isArray(rawTags) ? rawTags : [rawTags];
  const normalizedTags = tags.filter((tag) => tag && typeof tag === 'object').map((tag) => Object.freeze({ ...tag }));
  const maxStalenessSeconds = value.maxStalenessSeconds == null ? null : Number(value.maxStalenessSeconds);
  if (maxStalenessSeconds != null && (!Number.isFinite(maxStalenessSeconds) || maxStalenessSeconds < 0)) {
    throw new RawMongoConfigurationError('maxStalenessSeconds must be a non-negative number.');
  }
  if (mode === 'primary' && (normalizedTags.length || maxStalenessSeconds != null)) {
    throw new RawMongoConfigurationError('Primary read preference cannot use tags or maxStalenessSeconds.');
  }
  return Object.freeze({ mode, tags: Object.freeze(normalizedTags), maxStalenessSeconds, hedge: value.hedge || null });
}

function tagSetMatches(tags, requested) {
  return Object.entries(requested || {}).every(([key, value]) => String(tags?.[key]) === String(value));
}

function applyTagSets(servers, tagSets) {
  if (!tagSets?.length) return servers;
  for (const tagSet of tagSets) {
    const matched = servers.filter((server) => tagSetMatches(server.tags, tagSet));
    if (matched.length) return matched;
  }
  return [];
}

function lastWriteMS(server) {
  return server.lastWriteDate instanceof Date ? server.lastWriteDate.getTime() : null;
}

function secondaryStalenessMS(server, topologyDescription) {
  const descriptions = Array.from(topologyDescription.servers.values());
  const primary = descriptions.find((candidate) => candidate.type === 'RSPrimary');
  const serverWrite = lastWriteMS(server);
  if (serverWrite == null) return Number.POSITIVE_INFINITY;

  if (primary) {
    const primaryWrite = lastWriteMS(primary);
    if (primaryWrite == null) return Number.POSITIVE_INFINITY;
    return Math.max(0,
      (server.lastUpdateTime - serverWrite)
      - (primary.lastUpdateTime - primaryWrite)
      + topologyDescription.heartbeatFrequencyMS,
    );
  }

  const maxWrite = Math.max(...descriptions.map(lastWriteMS).filter(Number.isFinite));
  if (!Number.isFinite(maxWrite)) return Number.POSITIVE_INFINITY;
  return Math.max(0, maxWrite - serverWrite + topologyDescription.heartbeatFrequencyMS);
}

function applyMaxStaleness(servers, preference, topologyDescription) {
  if (preference.maxStalenessSeconds == null) return servers;
  const maxStalenessMS = preference.maxStalenessSeconds * 1000;
  const minimumMS = Math.max(90_000, topologyDescription.heartbeatFrequencyMS + 10_000);
  if (maxStalenessMS < minimumMS) {
    throw new RawMongoConfigurationError(`maxStalenessSeconds must be at least ${Math.ceil(minimumMS / 1000)} seconds.`);
  }
  return servers.filter((server) => server.type !== 'RSSecondary' || secondaryStalenessMS(server, topologyDescription) <= maxStalenessMS);
}

function selectReplicaSet(servers, preference) {
  const primary = servers.filter((server) => server.type === 'RSPrimary');
  const secondary = servers.filter((server) => server.type === 'RSSecondary');
  switch (preference.mode) {
    case 'primary': return primary;
    case 'primaryPreferred': return primary.length ? primary : applyTagSets(secondary, preference.tags);
    case 'secondary': return applyTagSets(secondary, preference.tags);
    case 'secondaryPreferred': {
      const tagged = applyTagSets(secondary, preference.tags);
      return tagged.length ? tagged : primary;
    }
    case 'nearest': return applyTagSets([...primary, ...secondary], preference.tags);
    default: return [];
  }
}

function applyLatencyWindow(servers, localThresholdMS = 15) {
  if (!servers.length) return [];
  const finite = servers.filter((server) => Number.isFinite(server.roundTripTimeMS));
  if (!finite.length) return servers;
  const fastest = Math.min(...finite.map((server) => server.roundTripTimeMS));
  const threshold = Math.max(0, Number(localThresholdMS || 0));
  return servers.filter((server) => !Number.isFinite(server.roundTripTimeMS) || server.roundTripTimeMS <= fastest + threshold);
}

export function selectServerDescriptions(topologyDescription, operationContext, options = {}) {
  const requested = normalizeReadPreference(operationContext.readPreference || options.readPreference || 'primary');
  const forcePrimary = operationContext.classification?.write
    || operationContext.classification?.transactionCommand
    || operationContext.session?.inTransaction;
  const preference = forcePrimary ? normalizeReadPreference('primary') : requested;
  let servers = Array.from(topologyDescription.servers.values()).filter((server) => server.selectable);

  if (topologyDescription.type === 'Sharded') servers = servers.filter((server) => server.type === 'Mongos');
  else if (topologyDescription.type === 'LoadBalanced') servers = servers.filter((server) => server.type === 'LoadBalancer');
  else if (topologyDescription.type === 'Single') servers = servers.slice(0, 1);
  else servers = selectReplicaSet(servers, preference);

  if (!servers.length) return [];
  servers = applyMaxStaleness(servers, preference, topologyDescription);
  return applyLatencyWindow(servers, options.localThresholdMS ?? 15);
}

export function chooseServer(candidates, options = {}) {
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  if (options.random === false) {
    return candidates.reduce((best, candidate) => candidate.operationCount < best.operationCount ? candidate : best);
  }
  const firstIndex = Math.floor(Math.random() * candidates.length);
  let secondIndex = Math.floor(Math.random() * candidates.length);
  if (secondIndex === firstIndex) secondIndex = (firstIndex + 1) % candidates.length;
  const first = candidates[firstIndex]; const second = candidates[secondIndex];
  return first.operationCount <= second.operationCount ? first : second;
}
