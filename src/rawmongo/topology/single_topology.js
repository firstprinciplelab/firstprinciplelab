'use strict';

/**
 * Compatibility name for applications that deep-imported SingleTopology.
 * It now delegates to the same topology kernel used by MongoClient.
 */
export { SingleTopologyAdapter as SingleTopology } from './topology.js';
export { SingleTopologyAdapter as default } from './topology.js';
