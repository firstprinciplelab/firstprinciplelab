'use strict';
import { b64url, hex, constantTimeEqual, randomBytesSafe as random } from '../../enc/Encoding.js';
import { coreV1 } from '../../enc/CanonicalEncoder.js';
export { b64url, hex };
export function stableStringify(value) { return coreV1(value); }
export function ctEqual(a, b) { return constantTimeEqual(a, b); }
export function randomBytesSafe(size) { return random(size, { maxBytes: 65_536 }); }
export default { b64url, hex, stableStringify, ctEqual, randomBytesSafe };
