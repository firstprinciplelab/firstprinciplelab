'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('./BsonMetrics.js');
export const BsonMetrics = api.BsonMetrics;
export default BsonMetrics;
