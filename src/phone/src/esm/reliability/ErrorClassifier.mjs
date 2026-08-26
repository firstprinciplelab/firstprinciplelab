
'use strict';

import { ProviderError } from '../errors/PhoneError.mjs';

const NETWORK_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

export class ErrorClassifier {
  classify(error, context = {}) {
    if (error instanceof ProviderError) {
      if (!error.provider && context.provider) error.provider = context.provider;
      return error;
    }
    const code = error?.code || null;
    const aborted = error?.name === 'AbortError' || code === 'ABORT_ERR';
    const retryable = aborted || NETWORK_CODES.has(code) || error?.retryable === true;
    return new ProviderError(error?.message || String(error), {
      provider: context.provider,
      code: aborted ? 'PHONE_PROVIDER_ABORTED' : (code ? `PHONE_PROVIDER_${code}` : 'PHONE_PROVIDER_UNKNOWN_ERROR'),
      cause: error,
      retryable,
      ambiguous: error?.ambiguous === true,
      status: aborted ? 499 : 502,
    });
  }
}

export default ErrorClassifier;
