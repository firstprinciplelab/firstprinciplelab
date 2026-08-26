'use strict';

import { SecurityContext } from '../contracts/SecurityContext.js';
import { fingerprint, redact, sanitizeIdentifier } from '../support/safe.js';

export class SecurityContextFactory {
  constructor(options = {}) {
    this.options = {
      application: options.application || process.env.APP_NAME || 'RawNode',
      environment: options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development',
      trustForwardedHeaders: options.trustForwardedHeaders === true,
      trustTenantHeaders: options.trustTenantHeaders === true,
      trustDeviceHeaders: options.trustDeviceHeaders === true,
      tenantHeaders: options.tenantHeaders || ['x-tenant-id'],
      requestIdHeaders: options.requestIdHeaders || ['x-request-id', 'x-correlation-id'],
      fingerprintKey: options.fingerprintKey || null,
      includeUserAgent: options.includeUserAgent === true,
      includeIdentityNames: options.includeIdentityNames === true,
      actorResolver: options.actorResolver || null,
      tenantResolver: options.tenantResolver || null,
      tokenResolver: options.tokenResolver || null,
      sessionResolver: options.sessionResolver || null,
      deviceResolver: options.deviceResolver || null,
    };
  }

  async from(input = {}, overrides = {}) {
    if (input instanceof SecurityContext) return Object.keys(overrides).length ? input.with(overrides) : input;
    const req = input.req || input.request || (looksLikeRequest(input) ? input : null);
    const connection = input.connection || input.socket || null;
    const protocol = overrides.protocol || input.protocol || inferProtocol(req, connection, input);
    const headers = normalizeHeaders(req?.headers || input.headers || connection?.headers || {});
    const tenant = overrides.tenant || await this.resolveTenant({ input, req, connection, headers });
    const actor = overrides.actor || await this.resolveActor({ input, req, connection, headers });
    const token = overrides.token || await this.resolveToken({ input, req, connection, headers });
    const session = overrides.session || await this.resolveSession({ input, req, connection, headers });
    const device = overrides.device || await this.resolveDevice({ input, req, connection, headers });
    const network = this.network(req, connection, headers, input);
    const transport = this.transport(req, connection, input, protocol);
    const trace = this.trace(req, headers, input, overrides);
    const assurance = normalizeAssurance(input, req, actor, token, session, transport);

    return new SecurityContext({
      ...input,
      ...overrides,
      application: overrides.application || this.options.application,
      environment: overrides.environment || this.options.environment,
      kind: overrides.kind || inferKind(req, connection, input),
      protocol,
      operation: overrides.operation || input.operation || routeOperation(req) || input.event || input.action || 'unknown',
      tenant,
      actor,
      subject: overrides.subject || input.subject || actor,
      token,
      session,
      device,
      network,
      transport,
      trace,
      assurance,
      request: req ? requestSnapshot(req) : input.requestSnapshot || {},
      resource: overrides.resource || input.resource || {},
      attributes: { ...(input.attributes || {}), ...(overrides.attributes || {}) },
    });
  }

  async fromHttp(req, res = null, overrides = {}) { return await this.from({ req, res, kind: 'http', protocol: 'http' }, overrides); }
  async fromWebSocket(connection, overrides = {}) { return await this.from({ connection, kind: 'websocket', protocol: 'websocket' }, overrides); }
  async fromTcp(connection, overrides = {}) { return await this.from({ connection, kind: 'tcp', protocol: 'tcp' }, overrides); }
  async fromUdp(packet, peer, overrides = {}) { return await this.from({ packet, peer, connection: peer, kind: 'udp', protocol: 'udp' }, overrides); }
  async fromJob(job, overrides = {}) { return await this.from({ job, kind: 'job', protocol: 'internal', operation: job?.name || job?.type || 'job' }, overrides); }
  async fromEvent(event, overrides = {}) { return await this.from({ event, kind: 'event', protocol: 'internal', operation: event?.name || event?.event || 'event' }, overrides); }

  async resolveActor(context) {
    if (typeof this.options.actorResolver === 'function') return redact(await this.options.actorResolver(context));
    const source = context.input.actor || context.input.user || context.req?.user || context.req?.auth?.user || context.connection?.user || context.connection?.auth?.user || null;
    if (!source) return null;
    const id = source.id ?? source._id ?? source.userId ?? source.sub ?? null;
    return identity(source, id, this.options.fingerprintKey, 'actor', this.options.includeIdentityNames);
  }

  async resolveTenant(context) {
    if (typeof this.options.tenantResolver === 'function') return redact(await this.options.tenantResolver(context));
    const source = context.input.tenant || context.req?.tenant || context.connection?.tenant || null;
    let id = source?.id ?? source?._id ?? source?.tenantId ?? context.input.tenantId ?? context.req?.tenantId ?? null;
    if (!id && this.options.trustTenantHeaders) {
      for (const name of this.options.tenantHeaders) {
        if (context.headers[name]) { id = context.headers[name]; break; }
      }
    }
    return id ? identity(source || { id }, id, this.options.fingerprintKey, 'tenant', this.options.includeIdentityNames) : null;
  }

  async resolveToken(context) {
    if (typeof this.options.tokenResolver === 'function') return redact(await this.options.tokenResolver(context));
    const auth = context.req?.auth || context.connection?.auth || context.input.auth || null;
    const payload = auth?.payload || auth?.claims || context.input.token?.payload || context.input.token || null;
    const raw = auth?.token || context.input.rawToken || bearerToken(context.headers.authorization) || context.input.tokenValue || null;
    if (!payload && !raw) return null;
    return {
      id: payload?.jti || context.input.token?.id || null,
      jti: payload?.jti || null,
      kid: auth?.kid || context.input.token?.kid || null,
      issuer: payload?.iss || null,
      audience: payload?.aud || null,
      subject: payload?.sub || null,
      fingerprint: raw ? fingerprint(raw, { key: this.options.fingerprintKey, domain: 'rawnode:security:token:v1' }) : null,
      senderConstrained: !!(payload?.cnf || auth?.dpop || context.input.token?.senderConstrained),
    };
  }

  async resolveSession(context) {
    if (typeof this.options.sessionResolver === 'function') return redact(await this.options.sessionResolver(context));
    const source = context.req?.session || context.connection?.session || context.input.session || null;
    if (!source) return null;
    const id = source.id || source.sessionId || source._id || context.req?.sessionID || null;
    return {
      id: id ? String(id) : null,
      fingerprint: id ? fingerprint(id, { key: this.options.fingerprintKey, domain: 'rawnode:security:session:v1' }) : null,
      userId: source.userId || source.user_id || source.meta?.userId || null,
      tenantId: source.tenantId || source.tenant_id || source.meta?.tenantId || null,
      createdAt: source.createdAt || source.created_at || source.meta?.createdAt || null,
      authenticatedAt: source.authenticatedAt || source.authenticated_at || source.meta?.authenticatedAt || null,
      mfa: source.mfa === true || source.meta?.mfa === true,
    };
  }

  async resolveDevice(context) {
    if (typeof this.options.deviceResolver === 'function') return redact(await this.options.deviceResolver(context));
    const source = context.input.device || context.req?.device || context.connection?.device || null;
    const id = source?.id || (this.options.trustDeviceHeaders ? context.headers['x-device-id'] : null) || null;
    if (!id) return null;
    return { id: String(id), trusted: source?.trusted === true, fingerprint: fingerprint(id, { key: this.options.fingerprintKey, domain: 'rawnode:security:device:v1' }) };
  }

  network(req, connection, headers, input) {
    const remote = connection?.remoteAddress || connection?.socket?.remoteAddress || req?.socket?.remoteAddress || input.peer?.address || input.remoteAddress || null;
    const forwarded = this.options.trustForwardedHeaders ? firstForwarded(headers['x-forwarded-for']) : null;
    const ip = forwarded || remote;
    const port = connection?.remotePort || connection?.socket?.remotePort || req?.socket?.remotePort || input.peer?.port || input.remotePort || null;
    return {
      ip: ip ? String(ip) : null,
      ipFingerprint: ip ? fingerprint(ip, { key: this.options.fingerprintKey, domain: 'rawnode:security:ip:v1' }) : null,
      port: Number.isFinite(Number(port)) ? Number(port) : null,
      forwarded: !!forwarded,
      userAgent: this.options.includeUserAgent ? headers['user-agent'] || null : undefined,
      origin: headers.origin || null,
      host: headers.host || null,
    };
  }

  transport(req, connection, input, protocol) {
    const encrypted = !!(req?.socket?.encrypted || connection?.encrypted || connection?.socket?.encrypted || input.secure || input.tls);
    return {
      protocol,
      encrypted,
      secure: encrypted || protocol === 'https' || protocol === 'wss',
      connectionId: connection?.id || input.connectionId || null,
      localAddress: connection?.localAddress || connection?.socket?.localAddress || req?.socket?.localAddress || null,
      localPort: connection?.localPort || connection?.socket?.localPort || req?.socket?.localPort || null,
      alpn: connection?.alpnProtocol || connection?.socket?.alpnProtocol || req?.socket?.alpnProtocol || null,
    };
  }

  trace(req, headers, input, overrides) {
    let requestId = overrides.requestId || input.requestId || req?.id || req?.requestId || null;
    if (!requestId) for (const name of this.options.requestIdHeaders) { if (headers[name]) { requestId = headers[name]; break; } }
    return {
      requestId: requestId ? sanitizeIdentifier(requestId, null, 256) : null,
      correlationId: overrides.correlationId || input.correlationId || headers['x-correlation-id'] || requestId || null,
      traceId: overrides.traceId || input.traceId || headers.traceparent || null,
      spanId: overrides.spanId || input.spanId || null,
    };
  }
}

function identity(source, id, key, domain, includeName = false) {
  return {
    id: id == null ? null : String(id),
    type: source?.type || null,
    name: includeName ? (source?.name || source?.username || null) : null,
    fingerprint: id == null ? null : fingerprint(id, { key, domain: `rawnode:security:${domain}:v1` }),
  };
}
function normalizeHeaders(value) { const output = {}; for (const [key, child] of Object.entries(value || {})) output[String(key).toLowerCase()] = Array.isArray(child) ? child.join(',') : child == null ? null : String(child); return output; }
function firstForwarded(value) { return value ? String(value).split(',')[0].trim() || null : null; }
function bearerToken(value) { const match = /^\s*Bearer\s+([^\s,]+)\s*$/i.exec(String(value || '')); return match?.[1] || null; }
function looksLikeRequest(value) { return !!value && typeof value === 'object' && !!value.headers && (!!value.method || !!value.url || !!value.socket); }
function inferKind(req, connection, input) { if (req) return 'http'; if (input.packet || input.peer) return 'udp'; if (connection) return input.kind || 'connection'; if (input.job) return 'job'; if (input.event) return 'event'; return input.kind || 'operation'; }
function inferProtocol(req, connection, input) { if (input.packet || input.peer) return 'udp'; if (input.kind === 'websocket' || connection?.protocol === 'websocket') return 'websocket'; if (input.kind === 'tcp') return 'tcp'; if (req) return req.socket?.encrypted ? 'https' : 'http'; return input.protocol || 'internal'; }
function routeOperation(req) { return req?.route?.name || req?.route?.path || req?.matchedRoute?.name || req?.matchedRoute?.path || `${String(req?.method || '').toUpperCase()} ${req?.path || req?.url || ''}`.trim() || null; }
function requestSnapshot(req) { return { method: req?.method || null, path: req?.path || req?.url || null, route: req?.route?.name || req?.matchedRoute?.name || null, contentType: req?.headers?.['content-type'] || null, contentLength: Number(req?.headers?.['content-length']) || null }; }
function normalizeAssurance(input, req, actor, token, session, transport) {
  const supplied = input.assurance && typeof input.assurance === 'object' && !Array.isArray(input.assurance)
    ? input.assurance
    : {};
  const authenticatedAt = input.authenticatedAt
    || supplied.authenticatedAt
    || session?.authenticatedAt
    || req?.auth?.authenticatedAt
    || null;
  const parsedAuthenticatedAt = authenticatedAt ? new Date(authenticatedAt).getTime() : Number.NaN;
  const age = Number.isFinite(parsedAuthenticatedAt) ? Math.max(0, Date.now() - parsedAuthenticatedAt) : null;
  return {
    authenticated: supplied.authenticated === true
      || !!(input.authenticated || actor || token?.subject || session?.userId || req?.auth?.payload),
    mfa: supplied.mfa === true
      || input.mfa === true
      || session?.mfa === true
      || req?.auth?.mfa === true
      || req?.user?.mfa === true,
    recentAuthentication: supplied.recentAuthentication === true || input.recentAuthentication === true,
    authenticationAgeMs: Number.isFinite(Number(supplied.authenticationAgeMs))
      ? Math.max(0, Number(supplied.authenticationAgeMs))
      : age,
    senderConstrained: supplied.senderConstrained === true || token?.senderConstrained === true,
    secureTransport: supplied.secureTransport === true || transport.secure === true,
    trustedDevice: supplied.trustedDevice === true
      || input.trustedDevice === true
      || input.device?.trusted === true,
    level: supplied.level || input.assuranceLevel || null,
    methods: Array.isArray(supplied.methods)
      ? [...supplied.methods]
      : Array.isArray(input.authenticationMethods)
        ? [...input.authenticationMethods]
        : [],
  };
}

export default SecurityContextFactory;
