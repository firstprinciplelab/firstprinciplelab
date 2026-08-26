'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Provider = require('../../../ValidatorServiceProvider.js');
export const ValidatorServiceProvider = Provider.ValidatorServiceProvider || Provider;
export default ValidatorServiceProvider;
