'use strict';

import { ProviderError } from '../errors/index.mjs';

export async function readResponseBody(response, options = {}) {
  const maxBytes = Math.max(1, Number(options.maxBytes) || 2 * 1024 * 1024);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      response.destroy();
      throw new ProviderError('Provider response exceeded the configured limit', { code: 'PHONE_PROVIDER_RESPONSE_TOO_LARGE', retryable: false });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

export function parseResponseBody(buffer, contentType = '', responseType = 'auto') {
  if (responseType === 'buffer') return buffer;
  const text = buffer.toString('utf8');
  if (responseType === 'text') return text;
  const json = responseType === 'json' || /(?:application|text)\/(?:[^;]+\+)?json/i.test(contentType);
  if (!text) return json ? null : '';
  if (json || responseType === 'auto') {
    try { return JSON.parse(text); }
    catch (error) {
      if (responseType === 'json') throw new ProviderError(`Provider returned invalid JSON: ${error.message}`, { code: 'PHONE_PROVIDER_INVALID_JSON', retryable: false, cause: error });
    }
  }
  return text;
}
