'use strict';
export default class AuthenticateSocket {
  static protocols = ['ws'];
  async handle(context, next) {
    const token = context.request.query?.token;
    if (!token) throw Object.assign(new Error('Unauthenticated'), { code: 'WS_UNAUTHENTICATED', status: 401, expose: true });
    context.request.user = { id: String(token) };
    return await next();
  }
}
