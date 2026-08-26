'use strict';

const { FormRequest, ValidationException } = require('./FormRequest');
const { ValidatorManager } = require('../ValidatorManager');

function collectInput(req, source = 'body') {
  if (typeof source === 'function') return source(req);
  if (source === 'all') return { ...(req.params || {}), ...(req.query || {}), ...(req.body || {}) };
  if (source === 'query') return req.query || {};
  if (source === 'params') return req.params || {};
  if (source === 'headers') return req.headers || {};
  return req.body || {};
}

function sendValidationError(req, res, result, options = {}) {
  const status = options.status || 422;
  if (req?.session) {
    if (typeof req.session.flash === 'function') {
      req.session.flash('errors', result.errors);
      req.session.flash('old', collectInput(req, options.source));
    } else {
      req.session.errors = result.errors;
      req.session.old = collectInput(req, options.source);
    }
  }
  if (typeof options.onError === 'function') return options.onError(result, req, res);
  const body = options.problemDetails === false
    ? { message: options.message || 'Validation failed.', errors: result.errors }
    : result.toProblemDetails({ instance: req?.url });
  if (res?.status && res?.json) return res.status(status).json(body);
  const raw = res?.raw || res;
  if (raw) {
    raw.statusCode = status;
    raw.setHeader?.('content-type', 'application/problem+json; charset=utf-8');
    raw.end?.(JSON.stringify(body));
  }
  return undefined;
}

function createValidationMiddleware(schemaOrRequest, options = {}) {
  let manager = options.manager || null;
  let ownsManager = false;
  const middleware = async function validationMiddleware(req, res, next) {
    try {
      const app = options.app || req?.app;
      manager ||= (() => { try { return app?.resolve?.('validator.manager') || null; } catch { return null; } })();
      if (!manager) {
        manager = new ValidatorManager({ profile: options.profile || 'enterprise', adapters: options.adapters, events: options.events, logger: options.logger });
        ownsManager = true;
      }
      let result;
      if (typeof schemaOrRequest === 'function' && (schemaOrRequest.prototype instanceof FormRequest || schemaOrRequest === FormRequest)) {
        const request = new schemaOrRequest({ app, req, res, manager });
        result = await request.validate(collectInput(req, options.source || 'body'), options.context?.(req, res) || {});
        req.formRequest = request;
      } else {
        const validator = manager.make(schemaOrRequest, options);
        result = await validator.validateAsync(collectInput(req, options.source || 'body'), {
          request: req,
          user: req?.user,
          tenantId: req?.tenantId,
          teamId: req?.teamId,
          guard: req?.guard,
          transport: options.transport || 'http',
          signal: req?.signal,
          ...(typeof options.context === 'function' ? await options.context(req, res) : options.context || {}),
        });
      }
      req.validationResult = result;
      req.validated = () => result.validated();
      req.safe = () => result.safe();
      if (!result.isValid) return sendValidationError(req, res, result, options);
      return next();
    } catch (error) {
      if (error instanceof ValidationException && error.result) return sendValidationError(req, res, error.result, options);
      if (typeof options.onException === 'function') return options.onException(error, req, res, next);
      throw error;
    }
  };
  middleware.close = async () => {
    if (ownsManager) await manager?.close?.();
    manager = options.manager || null;
    ownsManager = false;
  };
  middleware.manager = () => manager;
  return middleware;
}

function attachValidationHelpers(requestPrototype, manager) {
  if (!requestPrototype || typeof requestPrototype !== 'object') throw new TypeError('attachValidationHelpers() requires a request prototype.');
  if (!requestPrototype.validate) {
    Object.defineProperty(requestPrototype, 'validate', {
      configurable: true,
      value: async function validate(rules, options = {}) {
        const resolved = options.manager || manager || this.app?.resolve?.('validator.manager') || null;
        const activeManager = resolved || new ValidatorManager({ profile: options.profile || 'enterprise' });
        const ownsManager = !resolved;
        try {
          const result = await activeManager.validateAsync(rules, options.data || this.body || {}, {
            request: this,
            user: this.user,
            tenantId: this.tenantId,
            teamId: this.teamId,
            transport: options.transport || 'http',
            signal: this.signal,
            ...(options.context || {}),
          }, options);
          this.validationResult = result;
          this.validated = () => result.validated();
          this.safe = () => result.safe();
          if (!result.isValid && options.throw !== false) throw new ValidationException(result);
          return result;
        } finally {
          if (ownsManager) await activeManager.close();
        }
      },
    });
  }
  return requestPrototype;
}

module.exports = { createValidationMiddleware, attachValidationHelpers, sendValidationError, collectInput };


