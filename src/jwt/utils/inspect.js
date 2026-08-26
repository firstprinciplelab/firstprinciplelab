'use strict';

import { Buffer } from 'node:buffer';
import { splitCompactToken } from '../security/TokenParser.js';
import { tryDecodeJSON } from './base64.js';

export function inspectToken(input, options = {}) {
  const parts = splitCompactToken(input, options);
  const headerResult = tryDecodeJSON(parts.rawHeader, { strict: options.strict === true, strictUtf8: options.strictUtf8 === true });
  const payloadResult = tryDecodeJSON(parts.rawPayload, { strict: options.strict === true, strictUtf8: options.strictUtf8 === true });
  return {
    trusted: false,
    header: headerResult.ok ? headerResult.value : null,
    payload: payloadResult.ok ? payloadResult.value : null,
    errors: [headerResult.ok ? null : headerResult.error, payloadResult.ok ? null : payloadResult.error].filter(Boolean),
    segments: {
      headerBytes: Buffer.byteLength(parts.rawHeader),
      payloadBytes: Buffer.byteLength(parts.rawPayload),
      signatureBytes: Buffer.byteLength(parts.rawSignature),
      tokenBytes: parts.tokenBytes,
    },
  };
}

export default inspectToken;
