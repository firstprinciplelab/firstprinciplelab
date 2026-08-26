'use strict';

import { UniversalValidatorManager } from '../universal/UniversalValidatorManager.mjs';

const manager = new UniversalValidatorManager({ profile: 'browser', target: 'worker' });

self.addEventListener('message', async (event) => {
  const message = event.data || {};
  if (!message.id || message.type !== 'validate') return;
  try {
    const result = await manager.validateAsync(message.schema, message.data || {}, message.context || {}, { ...(message.options || {}), target: 'worker' });
    self.postMessage({ id: message.id, ok: true, result: result.toJSON() });
  } catch (error) {
    self.postMessage({ id: message.id, ok: false, error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } });
  }
});
