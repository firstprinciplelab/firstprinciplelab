'use strict';

import { RawRequest } from '../http/request.js';
import { RawResponse } from '../http/response.js';
import { attachAdapterLifecycle } from './lifecycle.js';

/**
 * Upgrade ordinary node:http request/response objects in place so an existing
 * native server can dispatch through RawNode without creating a second listener.
 */
export function prepareNodeRequestResponse(req, res, app = null) {
  if (!(req instanceof RawRequest)) {
    Object.setPrototypeOf(req, RawRequest.prototype);
    req.params ||= Object.create(null);
    req.baseUrl ||= '';
    req.originalUrl ||= req.url || '';
    req._parsedUrl ||= null;
    if (!Object.prototype.hasOwnProperty.call(req, 'body')) req.body = undefined;
    // req.context ||= null;
    // req.id ||= null;
    // req.signal ||= null;
    // req.abortController ||= null;

        req.context ||= null;
    req.id ||= null;
    // Adapted requests bypass the RawRequest constructor.
    Object.defineProperty(req, 'signal', {
      value: req.signal ?? null,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    req.abortController ||= null;
    req.route ||= null;
    req.routeName ||= null;
    req.domainParams ||= null;
  }

  if (!(res instanceof RawResponse)) Object.setPrototypeOf(res, RawResponse.prototype);
  req.res = res;
  res.req = req;
  if (app) {
    req.app = app;
    res.app = app;
  }
  res.locals ||= Object.create(null);
  return { req, res };
}

export function createNodeHandler(app, options = {}) {
  if (!app || typeof app.handle !== 'function') throw new TypeError('createNodeHandler(app) requires a RawNode application.');
  return function rawnodeNodeHandler(req, res) {
    prepareNodeRequestResponse(req, res, app);
    const lifecycle = attachAdapterLifecycle(app, req, res, { transport: options.transport || 'node' });
    try {
      const result = app.handle(req, res, options.out);
      if (result && typeof result.then === 'function') {
        result.catch((error) => {
          if (res.writableEnded) app._onLateError?.(error, req, res);
          else app._dispatchError?.(error, req, res);
        });
      }
      return result;
    } catch (error) {
      if (res.writableEnded) {
        lifecycle?.finalize('error', error);
        return app._onLateError?.(error, req, res);
      }
      return app._dispatchError?.(error, req, res);
    }
  };
}

export default createNodeHandler;
