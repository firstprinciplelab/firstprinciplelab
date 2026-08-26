'use strict';
export class Middleware {
  async handle(_context, next) { return next(); }
}
export default Middleware;
