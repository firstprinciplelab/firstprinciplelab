'use strict';

import { normalizeTcpOptions, validateTcpConfiguration } from './TcpConfiguration.js';

export { validateTcpConfiguration };

export function validateTcpOptions(options = {}, behavior = {}) {
  try {
    const normalized = normalizeTcpOptions(options);
    return { ok: true, errors: [], warnings: [], value: normalized };
  } catch (error) {
    if (behavior.throwOnError === true) throw error;
    return {
      ok: false,
      errors: [{ code: error?.code || 'TCP_CONFIGURATION_ERROR', message: error?.message || String(error), meta: error?.meta || null }],
      warnings: [],
      value: null,
    };
  }
}
