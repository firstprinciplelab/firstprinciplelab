'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const config = require('./validator.js');
export default config;
export const validator = config;
