'use strict';

import { normalizeReadPreference, selectServerDescriptions } from './selector.js';

export { normalizeReadPreference };

/**
 * Compatibility adapter for the earlier server-wrapper selector API.
 */
export function selectByReadPreference(servers, readPreference, options = {}) {
  const serverList = Array.from(servers || []);
  const descriptions = new Map(serverList.map((server) => [
    server.address || server.description?.address,
    server.description || server,
  ]));
  const topologyDescription = {
    type: options.topologyType || inferType(descriptions),
    servers: descriptions,
    heartbeatFrequencyMS: Number(options.heartbeatFrequencyMS || 10_000),
  };
  const selected = selectServerDescriptions(topologyDescription, {
    classification: { write: false },
    readPreference,
  }, options);
  const byAddress = new Map(serverList.map((server) => [server.address || server.description?.address, server]));
  return selected.map((description) => byAddress.get(description.address) || description);
}

function inferType(descriptions) {
  const values = Array.from(descriptions.values());
  if (values.some((server) => server.type === 'Mongos')) return 'Sharded';
  if (values.some((server) => server.type === 'RSPrimary')) return 'ReplicaSetWithPrimary';
  if (values.some((server) => String(server.type).startsWith('RS'))) return 'ReplicaSetNoPrimary';
  return 'Single';
}
