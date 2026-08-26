'use strict';
export function authenticate() { return async (_request, _response, next) => await next?.(); }
export default Object.freeze({ authenticate });
