'use strict';

// app/Middleware/AppleMiddleware.js

/**
 * HTTP Middleware.
 *
 * Usage (example):
 *   router.middleware(new AppleMiddleware(app))
 *   // or registered globally in Kernel / config
 */
export default class AppleMiddleware {
  constructor(app) {
    this.app = app;
  }

  async handle(request, response, next) {
    // Before request

    await next();

    // After response
  }
}
