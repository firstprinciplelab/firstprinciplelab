'use strict';
export default class SafeInboundPayload {
  async handle(context, next) {
    const value = context.request?.payload;
    if (value && typeof value === 'object') {
      for (const key of ['__proto__', 'prototype', 'constructor']) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          const error = new Error(`Unsafe TCP payload key '${key}'.`);
          error.code = 'TCP_CLIENT_PAYLOAD_UNSAFE';
          throw error;
        }
      }
    }
    return await next();
  }
}
