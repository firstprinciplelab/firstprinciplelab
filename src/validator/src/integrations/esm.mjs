'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('./index.js');
export default api;
export const { VALIDATION_PROTOCOL, VALIDATION_TRANSPORTS, validateRequestEnvelope, createResponseEnvelope, RemoteValidationController, ValidationTransportBridge, installValidatorEnterpriseServices } = api;
