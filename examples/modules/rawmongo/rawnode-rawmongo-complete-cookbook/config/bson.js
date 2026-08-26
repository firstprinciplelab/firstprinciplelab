'use strict';

// Canonical RawBSON configuration wrapper. The uploaded RawBSON package is
// CommonJS; this application-owned ESM file exposes the exact current config.
import bsonConfig from '../vendor/bson/config/bson.js';
export default bsonConfig;
