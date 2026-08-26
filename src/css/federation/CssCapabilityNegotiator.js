'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssCapabilityNegotiator {
  negotiate(required = [], provided = [], options = {}) { const have = new Set(provided.map(String)); const missing = required.map(String).filter((capability) => !have.has(capability)); const optional = (options.optional || []).map(String).filter((capability) => have.has(capability)); return deepFreeze({ ok: missing.length === 0, required: [...new Set(required.map(String))], provided: [...have], missing, negotiated: [...new Set([...required.map(String).filter((value) => have.has(value)), ...optional])] }); }
}
export default CssCapabilityNegotiator;
