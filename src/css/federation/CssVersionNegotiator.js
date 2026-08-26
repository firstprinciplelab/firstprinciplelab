'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssVersionNegotiator {
  negotiate(required, provided, options = {}) { const expected = parse(required); const actual = parse(provided); const compatible = options.exact === true ? expected.raw === actual.raw : expected.major === actual.major && actual.minor >= expected.minor; return deepFreeze({ compatible, required: expected.raw, provided: actual.raw, reason: compatible ? null : expected.major !== actual.major ? 'major-version-mismatch' : 'minor-version-too-old' }); }
}
function parse(value) { const raw = String(value || '0.0.0').replace(/^[^0-9]*/, ''); const [major = 0, minor = 0, patch = 0] = raw.split(/[.-]/).map((part) => Number(part) || 0); return { raw, major, minor, patch }; }
export default CssVersionNegotiator;
