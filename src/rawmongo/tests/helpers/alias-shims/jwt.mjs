'use strict';
export async function authenticate() { return async (_req, _res, next) => next?.(); }
const jwt = Object.freeze({ authenticate });
export default jwt;
