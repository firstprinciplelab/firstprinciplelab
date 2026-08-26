'use strict';

import { sha256, stableStringify } from '../support/index.js';

export function definitionFingerprint(manifest = {}) {
  const { fingerprint, source, sourceChecksum, compiledAt, ...stable } = manifest || {};
  return sha256(stableStringify(stable));
}

export class EditorDefinitionFingerprint {
  static create(manifest) { return definitionFingerprint(manifest); }
  create(manifest) { return definitionFingerprint(manifest); }
}

export default EditorDefinitionFingerprint;
