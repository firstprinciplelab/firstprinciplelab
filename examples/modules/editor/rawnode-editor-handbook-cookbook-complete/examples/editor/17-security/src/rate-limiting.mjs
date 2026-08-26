'use strict';

import { EditorRateLimiter } from 'rawnode/editor';

export function createTenantScopedEditorLimiter(options = {}) {
  return new EditorRateLimiter({
    enabled: true,
    max: options.max ?? 60,
    windowMs: options.windowMs ?? 60_000,
    maxKeys: options.maxKeys ?? 100_000,
  });
}

export default createTenantScopedEditorLimiter;
