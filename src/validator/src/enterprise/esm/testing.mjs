'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('../testing/index.js');
export default api;
export const { ValidatorFake, FakeDatabaseAdapter } = api;
