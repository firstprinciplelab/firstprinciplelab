'use strict';

const { performance } = require('node:perf_hooks');
const { validateRequestEnvelope, createResponseEnvelope } = require('./ValidationProtocol');
const { safeError } = require('../platform/support');

class RemoteValidationController {
  constructor(options = {}) {
    if (!options.studio) throw new TypeError('RemoteValidationController requires ValidatorStudioManager.');
    this.studio = options.studio;
    this.security = options.security || null;
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 2 * 1024 * 1024));
    this.maxFields = Math.max(1, Number(options.maxFields || 10_000));
    this.failClosed = options.failClosed !== false;
    this.exposeErrors = options.exposeErrors === true;
    this.stats = { requests: 0, valid: 0, invalid: 0, rejected: 0, errors: 0, cancelled: 0 };
  }

  async validate(input, context = {}, options = {}) {
    this.stats.requests++;
    const parsed = validateRequestEnvelope(input, { maxBytes: options.maxBytes || this.maxBytes, maxFields: options.maxFields || this.maxFields, transport: options.transport || context.transport });
    if (!parsed.ok) { this.stats.rejected++; throw parsed.error; }
    const request = parsed.value;
    if (options.signal?.aborted) { this.stats.cancelled++; throw abortError(options.signal.reason); }
    const authorization = await this._authorize(request, context, options);
    if (authorization !== true) { this.stats.rejected++; throw Object.assign(new Error('Remote validation request is not authorized.'), { code: 'VALIDATION_REMOTE_FORBIDDEN', status: 403 }); }
    const startedAt = performance.now();
    try {
      const schema = this.studio.schema(request.schemaId);
      if (request.schemaBuildId) {
        const manifest = this.studio.buildManifest({ id: request.schemaId, target: 'browser' });
        if (manifest.buildId !== request.schemaBuildId && options.allowBuildMismatch !== true) {
          throw Object.assign(new Error('Validation schema build does not match the server.'), { code: 'VALIDATION_SCHEMA_BUILD_MISMATCH', status: 409, details: { expected: manifest.buildId, actual: request.schemaBuildId, refreshManifest: true } });
        }
      }
      const validationContext = {
        ...context,
        requestId: request.requestId || context.requestId,
        tenantId: request.tenantId || context.tenantId,
        teamId: request.teamId || context.teamId,
        locale: request.locale || context.locale,
        transport: request.transport,
        signal: options.signal || context.signal,
        deadlineMs: request.deadlineMs || context.deadlineMs,
        meta: { ...(context.meta || {}), ...(request.meta || {}), operationId: request.operationId, revision: request.revision, remoteValidation: true },
      };
      const result = await this.studio.validate(schema.id, request.data, validationContext, {
        ...options,
        signal: options.signal,
        fieldMask: request.fieldMask,
        authority: 'authoritative',
      });
      if (result?.isValid ?? result?.valid) this.stats.valid++; else this.stats.invalid++;
      const manifest = this.studio.buildManifest({ id: request.schemaId, target: 'browser' });
      return createResponseEnvelope(request, result, {
        schemaBuildId: manifest.buildId,
        authority: 'authoritative',
        serverTiming: { totalMs: performance.now() - startedAt },
      });
    } catch (error) {
      this.stats.errors++;
      throw error;
    }
  }

  async _authorize(request, context, options) {
    if (typeof options.authorize === 'function') return await options.authorize(request, context);
    if (typeof this.security?.authorizeValidation === 'function') return await this.security.authorizeValidation(request, context);
    if (typeof this.security?.allows === 'function') return await this.security.allows('validator.remote', { request, context });
    return options.requireAuthorization === true ? false : true;
  }

  async handleHttp(req, res, options = {}) {
    try {
      const input = req?.body || req?.input || {};
      const response = await this.validate(input, {
        requestId: req?.id || req?.requestId,
        tenantId: req?.tenantId || req?.tenant?.id,
        teamId: req?.teamId || req?.team?.id,
        locale: req?.locale,
        user: req?.user,
        transport: 'http',
        signal: req?.signal,
      }, options);
      return send(res, 200, response);
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      return send(res, status, { ok: false, error: this.exposeErrors || status < 500 ? safeError(error) : { code: error?.code || 'VALIDATION_REMOTE_FAILED', message: 'Remote validation failed.' } });
    }
  }

  snapshot() { return { maxBytes: this.maxBytes, maxFields: this.maxFields, failClosed: this.failClosed, stats: { ...this.stats } }; }
}

function send(res, status, payload) {
  if (res?.status && res?.json) return res.status(status).json(payload);
  const raw = res?.raw || res;
  if (raw?.setHeader) raw.setHeader('content-type', 'application/json; charset=utf-8');
  if (raw) raw.statusCode = status;
  raw?.end?.(JSON.stringify(payload));
  return payload;
}
function abortError(reason) { return Object.assign(reason instanceof Error ? reason : new Error('Remote validation was aborted.'), { code: 'VALIDATION_ABORTED', status: 499 }); }

module.exports = { RemoteValidationController };
