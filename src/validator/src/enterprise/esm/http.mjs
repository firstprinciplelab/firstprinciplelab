'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('../http.js');
export default api;
export const { createValidationMiddleware, attachValidationHelpers, sendValidationError, FormRequest, ValidationException } = api;
