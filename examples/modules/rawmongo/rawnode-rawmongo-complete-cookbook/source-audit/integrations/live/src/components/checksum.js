// src/live/src/components/checksum.js
'use strict';

// Deprecated compatibility shim. The canonical implementation lives in ../security/checksum.js.
import { signChecksum, verifyChecksum as verifyCanonicalChecksum } from '../security/checksum.js';

export function createChecksum(secret, data, componentName = '') {
  return signChecksum({ secret, componentName, data });
}

export function verifyChecksum(secret, data, checksum, componentName = '') {
  return verifyCanonicalChecksum({ secret, componentName, data, checksum });
}
