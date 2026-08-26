// src/rawnode-live/src/components/deepSet.js
'use strict';

import { deepSetSafe, parsePath, assertSafePath } from '../security/payload.js';

export function splitPath(path) {
  return parsePath(path);
}

export function deepSet(obj, path, value) {
  assertSafePath(path);
  return deepSetSafe(obj, path, value);
}
