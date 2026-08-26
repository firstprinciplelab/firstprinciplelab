'use strict';
import { redactTcpConfig, redactPayloadMeta } from '../config/redaction.js';

export function redactSensitive(value, options = {}) {
  return options.payload === true ? redactPayloadMeta(value) : redactTcpConfig(value);
}

export class SensitiveDataRedactor {
  redact(value) { return redactSensitive(value); }
  payload(value) { return redactSensitive(value, { payload: true }); }
}
export default SensitiveDataRedactor;
