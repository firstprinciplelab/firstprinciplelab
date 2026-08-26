'use strict';

import PublishedDocumentSnapshot from '../contracts/PublishedDocumentSnapshot.js';
import { hmacSha256, sha256, stableStringify } from '../support/index.js';

export class EditorPublicationIntegrity {
  constructor(options = {}) {
    this.algorithm = String(options.algorithm || (options.key ? 'hmac-sha256' : 'sha256')).toLowerCase();
    this.key = options.key || null;
    this.keyId = options.keyId || null;
  }
  digest(snapshot) {
    const value = snapshot instanceof PublishedDocumentSnapshot ? snapshot.toJSON() : { ...(snapshot || {}) };
    delete value.integrity;
    const canonical = stableStringify(value);
    if (this.algorithm === 'hmac-sha256') return hmacSha256(canonical, this.key);
    return sha256(canonical);
  }
  sign(snapshot) { return Object.freeze({ algorithm: this.algorithm, keyId: this.keyId, digest: this.digest(snapshot) }); }
  verify(snapshot) {
    const expected = snapshot?.integrity?.digest || null;
    const actual = this.digest(snapshot);
    return Object.freeze({ ok: !!expected && expected === actual, expected, actual, algorithm: snapshot?.integrity?.algorithm || this.algorithm, keyId: snapshot?.integrity?.keyId || this.keyId });
  }
}
export default EditorPublicationIntegrity;
