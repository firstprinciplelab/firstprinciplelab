'use strict';
export default class SafeDatagramPayload {
  async handle(context, next) {
    const value = context.request?.payload;
    if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, '__proto__')) {
      const error = new Error('Unsafe UDP payload.');
      error.code = 'UDP_CLIENT_PAYLOAD_UNSAFE';
      throw error;
    }
    return await next();
  }
}
