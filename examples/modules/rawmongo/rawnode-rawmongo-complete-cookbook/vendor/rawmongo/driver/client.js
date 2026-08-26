'use strict';

/**
 * Compatibility entry point.
 *
 * RawMongo historically shipped two independent MongoClient implementations.
 * The canonical implementation now lives in ./mongo_client.js; this file remains
 * as a stable re-export so deep imports continue to resolve to the same class.
 */
export { MongoClient } from './mongo_client.js';
export { MongoClient as default } from './mongo_client.js';
