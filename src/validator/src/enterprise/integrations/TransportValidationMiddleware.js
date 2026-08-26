'use strict';

function createMessageValidationMiddleware(manager, schema, options = {}) {
  const transport = options.transport || 'message';
  return async function validateMessage(payload, context = {}, next = undefined) {
    const result = await manager.validateAsync(schema, payload, { ...context, transport }, options);
    if (!result.isValid) {
      if (typeof options.onError === 'function') return options.onError(result, payload, context);
      const error = Object.assign(new Error('Message validation failed.'), { code: 'MESSAGE_VALIDATION_FAILED', status: 422, result });
      throw error;
    }
    if (typeof next === 'function') return next(result.validated(), result);
    return result;
  };
}

const createWebSocketValidationMiddleware = (manager, schema, options = {}) => createMessageValidationMiddleware(manager, schema, { ...options, transport: 'websocket' });
const createTcpValidationMiddleware = (manager, schema, options = {}) => createMessageValidationMiddleware(manager, schema, { ...options, transport: 'tcp' });
const createUdpValidationMiddleware = (manager, schema, options = {}) => createMessageValidationMiddleware(manager, schema, { ...options, transport: 'udp' });

module.exports = { createMessageValidationMiddleware, createWebSocketValidationMiddleware, createTcpValidationMiddleware, createUdpValidationMiddleware };


