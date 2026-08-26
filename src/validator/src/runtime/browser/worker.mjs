'use strict';
export const VALIDATOR_WORKER_ENTRY = new URL('../../../resources/assets/js/validator/workers/validator-worker.js', import.meta.url);
export function createValidatorWorker(options = {}) { return new Worker(options.url || VALIDATOR_WORKER_ENTRY, { type: 'module', name: options.name || 'rawnode-validator', ...(options.worker || {}) }); }
