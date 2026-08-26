'use strict';

// src/http/Response.js

import { Request } from "./Request.js";
import { STATUS_CODES } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
    appendSdspaVary,
    detectSdspaRequest,
    setSdspaHeaders,
    toSdspaPayload,
} from "./sdspa/SdspaProtocol.js";

const RES_POOL_MAX = 8192;
const RES_POOL = [];

const RN_REQ = "__rn_req";
const RN_RES = "__rn_res";
const RES_MACROS = new Map();
const RESETTABLE_TRANSPORT_METHODS = Object.freeze(["end", "write", "writeHead", "flushHeaders"]);

function isThenable(value) {
    return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}

function clientAbortError(raw) {
    const error = new Error("Client disconnected before the response completed");
    error.name = "ClientAbortError";
    error.code = "HTTP_CLIENT_ABORTED";
    error.status = 499;
    error.expose = false;
    error.remoteAddress = raw?.socket?.remoteAddress || null;
    return error;
}

function clearTransportOverrides(res) {
    for (const key of RESETTABLE_TRANSPORT_METHODS) {
        if (Object.prototype.hasOwnProperty.call(res, key)) {
            try { delete res[key]; } catch {}
        }
    }
}

function resolveCanonicalSdspa(app) {
    for (const key of ['sdspa.manager', 'sdspa']) {
        try {
            const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
            if (value && typeof value.transformRenderedDocument === 'function') return value;
        } catch {}
    }
    return null;
}

function routeRecordOf(req, res) {
    return req?.route || req?.raw?.route || res?.locals?.__rnRoute || null;
}

function sdspaRenderOptions(req, res, sharedData, explicit = {}, viewName = null) {
    const route = routeRecordOf(req, res);
    const meta = route?.meta && typeof route.meta === 'object' ? route.meta : {};
    const embedded = sharedData?.__rnSdspaOptions && typeof sharedData.__rnSdspaOptions === 'object'
        ? sharedData.__rnSdspaOptions
        : (sharedData?.sdspaOptions && typeof sharedData.sdspaOptions === 'object' ? sharedData.sdspaOptions : {});
    const supplied = explicit && typeof explicit === 'object' ? explicit : {};
    const first = (...values) => values.find((value) => value !== undefined && value !== null);
    return {
        ...embedded,
        ...supplied,
        name: first(supplied.name, embedded.name, route?.name),
        view: first(supplied.view, embedded.view, viewName),
        target: first(supplied.target, supplied.sdspaTarget, embedded.target, meta.sdspaTarget),
        layoutTarget: first(supplied.layoutTarget, supplied.sdspaLayoutTarget, embedded.layoutTarget, meta.sdspaLayoutTarget),
        layout: first(supplied.layout, supplied.sdspaLayout, embedded.layout, meta.sdspaLayout),
        layoutVersion: first(supplied.layoutVersion, supplied.sdspaLayoutVersion, embedded.layoutVersion, meta.sdspaLayoutVersion),
        layoutKey: first(supplied.layoutKey, supplied.layoutCompatibilityKey, supplied.sdspaLayoutKey, embedded.layoutKey, meta.sdspaLayoutKey),
        assets: first(supplied.assets, supplied.pageAssets, embedded.assets, meta.sdspaAssets),
        modules: first(supplied.modules, supplied.pageModules, embedded.modules, meta.sdspaModules),
        regions: first(supplied.regions, supplied.sdspaRegions, embedded.regions, meta.sdspaRegions),
        buildId: first(supplied.buildId, supplied.build, supplied.sdspaBuild, embedded.buildId, meta.sdspaBuild),
        importMapBuildId: first(supplied.importMapBuildId, supplied.sdspaImportMapBuild, embedded.importMapBuildId, meta.sdspaImportMapBuild),
        importMapHash: first(supplied.importMapHash, supplied.sdspaImportMapHash, embedded.importMapHash, meta.sdspaImportMapHash),
        title: first(supplied.title, embedded.title),
        head: first(supplied.head, embedded.head),
        state: first(supplied.state, embedded.state),
        cache: first(supplied.cache, embedded.cache),
        prefetch: first(supplied.prefetch, embedded.prefetch),
        hydration: first(supplied.hydration, embedded.hydration),
        transition: first(supplied.transition, embedded.transition),
        morph: first(supplied.morph, embedded.morph),
        preserveScroll: first(supplied.preserveScroll, embedded.preserveScroll),
        titleStrategy: first(supplied.titleStrategy, embedded.titleStrategy),
        status: first(supplied.status, embedded.status, res?.statusCode),
        metadata: { ...(meta || {}), ...(embedded.metadata || embedded.meta || {}), ...(supplied.metadata || supplied.meta || {}) },
    };
}

function shouldUseCanonicalSdspa(req, res, options = {}) {
    if (options.sdspa === false) return false;
    if (res?.locals?.__rnSdspaPage) return true;
    if (options.sdspa === true || options.serverSpa === true || options.liveSpa === true) return true;
    if (routeRecordOf(req, res)?.meta?.sdspa === true) return true;
    return detectSdspaRequest(req).enabled;
}


const HTTP_HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const UNIVERSAL_VIEW_BODY_MANAGED_HEADERS = new Set([
    'connection',
    'content-encoding',
    'content-length',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);
const UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS = Object.freeze([
    'autoBoot',
    'browserBoot',
    'browserEntry',
    'capabilities',
    'companions',
    'cspNonce',
    'descriptor',
    'domArtifact',
    'embed',
    'hydrate',
    'islands',
    'manifest',
    'nonce',
    'profile',
    'publicState',
    'publicStateKeys',
    'render',
    'resources',
    'rootClass',
    'rootSelector',
    'rootTag',
    'signal',
    'state',
    'wrapRoot',
]);
const UNIVERSAL_VIEW_MAX_HEADERS = 64;
const UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES = 256;
const UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES = 16 * 1024;
const UNIVERSAL_VIEW_MAX_HEADER_BYTES = 64 * 1024;

function hasOwn(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
}

function universalViewResponseError(message, code, details = null, cause = null) {
    const error = new TypeError(String(message));
    error.name = 'UniversalViewResponseError';
    error.code = String(code || 'HTTP_UNIVERSAL_VIEW_RESPONSE_ERROR');
    error.status = 500;
    error.statusCode = 500;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function resolveResponseService(app, key) {
    try {
        const value = app?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    try {
        const value = app?.container?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    return null;
}

function resolveUniversalViewRenderer(app) {
    const view = resolveResponseService(app, 'view');

    if (view && typeof view.renderUniversal === 'function') {
        return {
            source: 'view.renderUniversal',
            render: view.renderUniversal.bind(view),
        };
    }

    if (view?.universalView && typeof view.universalView.render === 'function') {
        return {
            source: 'view.universalView.render',
            render: view.universalView.render.bind(view.universalView),
        };
    }

    for (const key of ['view.universal', 'universal.view']) {
        const manager = resolveResponseService(app, key);
        if (manager && typeof manager.render === 'function') {
            return {
                source: `${key}.render`,
                render: manager.render.bind(manager),
            };
        }
    }

    throw universalViewResponseError(
        'RawNode Universal View is unavailable. Register the upgraded ViewServiceProvider before calling res.renderUniversal().',
        'HTTP_UNIVERSAL_VIEW_UNAVAILABLE',
    );
}

function normalizeUniversalViewResult(result, viewName = null) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw universalViewResponseError(
            'RawNode Universal View returned an invalid result object.',
            'HTTP_UNIVERSAL_VIEW_RESULT_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    if (typeof result.html !== 'string') {
        throw universalViewResponseError(
            'RawNode Universal View result.html must be a string.',
            'HTTP_UNIVERSAL_VIEW_HTML_INVALID',
            {
                viewName: viewName == null ? null : String(viewName),
                receivedType: typeof result.html,
            },
        );
    }

    if (
        result.headers !== undefined
        && result.headers !== null
        && (typeof result.headers !== 'object' || Array.isArray(result.headers))
    ) {
        throw universalViewResponseError(
            'RawNode Universal View result.headers must be an object when supplied.',
            'HTTP_UNIVERSAL_VIEW_HEADERS_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    return result;
}

function normalizeUniversalHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw universalViewResponseError(
                `Universal View response header '${name}' has an unsupported value.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw universalViewResponseError(
                `Universal View response header '${name}' contains a line break.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES) {
            throw universalViewResponseError(
                `Universal View response header '${name}' exceeds the byte limit.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyUniversalViewHeaders(response, headers = {}) {
    const entries = Object.entries(headers || {});
    if (entries.length > UNIVERSAL_VIEW_MAX_HEADERS) {
        throw universalViewResponseError(
            'Universal View response headers exceed the configured count limit.',
            'HTTP_UNIVERSAL_VIEW_HEADER_COUNT_LIMIT',
            {
                count: entries.length,
                max: UNIVERSAL_VIEW_MAX_HEADERS,
            },
        );
    }

    let totalBytes = 0;

    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);

        if (
            !name
            || !HTTP_HEADER_NAME.test(name)
            || nameBytes > UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES
        ) {
            throw universalViewResponseError(
                'Universal View produced an invalid HTTP header name.',
                'HTTP_UNIVERSAL_VIEW_HEADER_NAME_INVALID',
                {
                    name,
                    bytes: nameBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES,
                },
            );
        }

        if (UNIVERSAL_VIEW_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            continue;
        }

        const value = normalizeUniversalHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);

        totalBytes += nameBytes + valueBytes;
        if (totalBytes > UNIVERSAL_VIEW_MAX_HEADER_BYTES) {
            throw universalViewResponseError(
                'Universal View response headers exceed the total byte limit.',
                'HTTP_UNIVERSAL_VIEW_HEADER_BYTES_LIMIT',
                {
                    bytes: totalBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_BYTES,
                },
            );
        }

        // Security middleware, controller policy, and existing response headers
        // are authoritative. Universal View contributes only missing metadata.
        if (response.getHeader(name) !== undefined) continue;
        response.header(name, value);
    }

    return response;
}

function prepareUniversalViewOptions(req, res, input = {}) {
    const options = input && typeof input === 'object' && !Array.isArray(input)
        ? { ...input }
        : {};

    if (!hasOwn(options, 'signal') && req?.signal) {
        options.signal = req.signal;
    }

    if (!hasOwn(options, 'nonce') && !hasOwn(options, 'cspNonce')) {
        const nonce = res?.locals?.cspNonce
            ?? req?.cspNonce
            ?? req?.raw?.cspNonce
            ?? null;

        if (nonce !== null && nonce !== undefined && String(nonce).length) {
            options.nonce = String(nonce);
        }
    }

    return options;
}

function universalSdspaOptions(options = {}, result = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};

    for (const key of UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS) delete supplied[key];

    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};
    const headers = result?.headers && typeof result.headers === 'object'
        ? result.headers
        : {};
    const existingMetadata = supplied.metadata && typeof supplied.metadata === 'object'
        ? supplied.metadata
        : (supplied.meta && typeof supplied.meta === 'object' ? supplied.meta : {});

    if (supplied.hydration === undefined) {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            enabled: descriptor?.hydration?.enabled === true
                || headers['x-rawnode-view-hydration'] === 'enabled',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
        };
    } else if (supplied.hydration && typeof supplied.hydration === 'object') {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
            ...supplied.hydration,
        };
    }

    supplied.metadata = {
        ...existingMetadata,
        universalView: {
            id: descriptor.id || null,
            view: descriptor.view || null,
            buildId: descriptor.buildId || null,
            hydration: descriptor?.hydration?.enabled === true,
            stateSha256: result?.state?.sha256 || null,
        },
    };
    delete supplied.meta;

    return supplied;
}

function universalResponseSnapshot(result, viewName, rendererSource) {
    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};

    return {
        id: descriptor.id || null,
        view: descriptor.view || (viewName == null ? null : String(viewName)),
        buildId: descriptor.buildId || null,
        hydration: descriptor?.hydration?.enabled === true,
        stateSha256: result?.state?.sha256 || null,
        renderer: rendererSource || 'pre-rendered',
    };
}

const VIEW_USER_SECRETISH =
    /password|passwd|pwd|secret|token|remember|api_token|hash|pepper|key|mfa|totp|recovery|security_stamp/i;

function authViewId(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.getAuthIdentifier === "function") {
        try {
            const id = user.getAuthIdentifier();
            return id == null ? null : String(id);
        } catch {
            return null;
        }
    }

    const id = user.id ?? user._id ?? user.user_id ?? null;
    return id == null ? null : String(id);
}

function sanitizeViewUser(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.toAuthJSON === "function") {
        try {
            return user.toAuthJSON();
        } catch {
            // Fall through to defensive sanitizer.
        }
    }

    const out = Object.create(null);

    for (const [key, value] of Object.entries(user)) {
        if (VIEW_USER_SECRETISH.test(key)) continue;
        if (typeof value === "function" || typeof value === "symbol") continue;
        if (value === undefined) continue;

        if (key === "_id" || key === "id") {
            out.id = value == null ? null : String(value);
            continue;
        }

        out[key] = value;
    }

    if (out.id == null) {
        const id = authViewId(user);
        if (id != null) out.id = id;
    }

    return out;
}

function serializeCookie(name, value, options = {}) {
  const enc = options.encode || encodeURIComponent;
  let out = `${name}=${enc(String(value ?? ''))}`;
  if (options.maxAge != null) out += `; Max-Age=${Math.trunc(Number(options.maxAge) || 0)}`;
  if (options.domain) out += `; Domain=${options.domain}`;
  out += `; Path=${options.path || '/'}`;
  if (options.expires) out += `; Expires=${new Date(options.expires).toUTCString()}`;
  if (options.httpOnly !== false) out += '; HttpOnly';
  if (options.secure) out += '; Secure';
  if (options.sameSite) out += `; SameSite=${options.sameSite}`;
  if (options.priority) out += `; Priority=${options.priority}`;
  return out;
}

function settleFromRaw(raw, finished) {
  const res = raw[RN_RES];
  const req = raw[RN_REQ];

  // Prevent double settlement and detach the transport from pooled wrappers.
  raw[RN_RES] = null;
  raw[RN_REQ] = null;
  raw.removeListener("finish", finishFromRaw);
  raw.removeListener("close", closeFromRaw);

  if (!res) {
    if (finished && req) Request.release(req);
    else req?._markAborted?.(clientAbortError(raw));
    return;
  }

  res._settleTransport(raw, req, finished);
}

function finishFromRaw() {
  settleFromRaw(this, true);
}

function closeFromRaw() {
  // A close without finish is a premature client/socket disconnect. Never put
  // those wrappers back into the pool while user code may still be awaiting I/O.
  settleFromRaw(this, this.writableFinished === true);
}


export class Response {
    constructor(res, app, req) {
        this.raw = null;
        this.app = null;
        this.req = null;
        this.headersSent = false;
        this.locals = Object.create(null);
        this._lease = 0;
        this._pendingAsync = 0;
        this._transportSettled = false;
        this._transportFinished = false;
        this._aborted = false;
        this._released = false;
        this._requestForRelease = null;
        this._lastStatusCode = 200;
        this._lastStatusMessage = undefined;
        this._reset(res, app, req);
    }

    // Express-like compatibility: allow `res.statusCode = 404` (Router/Kernel use this)
    get statusCode() {
        return this.raw?.statusCode ?? this._lastStatusCode ?? 200;
    }

    set statusCode(code) {
        const normalized = Number(code);
        if (Number.isFinite(normalized)) this._lastStatusCode = Math.trunc(normalized);
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusCode = code;
    }

    get statusMessage() {
        return this.raw?.statusMessage ?? this._lastStatusMessage;
    }

    set statusMessage(msg) {
        this._lastStatusMessage = msg;
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusMessage = msg;
    }

    isAborted() {
        return this._aborted === true || this.req?.aborted === true;
    }

    isWritable() {
        const raw = this.raw;
        return !!raw && !this._released && !this._aborted && !raw.destroyed && !raw.closed && !raw.writableEnded;
    }

    canSetHeaders() {
        const raw = this.raw;
        return this.isWritable() && !raw.headersSent;
    }

    /**
     * Keep the wrapper lease alive until an async handler/middleware promise settles.
     * Router and Kernel call this internally; applications may use waitUntil() for
     * callback bridges that outlive the immediate handler frame.
     */
    _beginAsync() {
        if (this._released) return () => {};

        const lease = this._lease;
        this._pendingAsync++;
        let settled = false;

        return () => {
            if (settled) return;
            settled = true;
            if (this._lease !== lease) return;
            if (this._pendingAsync > 0) this._pendingAsync--;
            this._maybeRelease();
        };
    }

    _trackAsync(value) {
        if (!isThenable(value) || this._released) return value;
        const release = this._beginAsync();
        Promise.resolve(value).then(release, release);
        return value;
    }

    waitUntil(value) {
        return this._trackAsync(value);
    }

    _settleTransport(raw, req, finished) {
        if (this._transportSettled) return;

        this._transportSettled = true;
        this._transportFinished = finished === true;
        this._requestForRelease = req || this.req || null;
        this._lastStatusCode = raw?.statusCode ?? this._lastStatusCode;
        this._lastStatusMessage = raw?.statusMessage ?? this._lastStatusMessage;
        this.headersSent = !!(this.headersSent || raw?.headersSent || raw?.writableEnded || raw?.writableFinished);

        if (!this._transportFinished) {
            this._aborted = true;
            const reason = clientAbortError(raw);
            this.req?._markAborted?.(reason);
            req?._markAborted?.(reason);
        }

        this._maybeRelease();
    }

    _maybeRelease() {
        if (this._released || !this._transportSettled || this._pendingAsync > 0) return;

        // Prematurely closed responses are deliberately abandoned instead of pooled.
        // Callback-style work may still hold the wrapper even when no Promise was returned.
        if (this._aborted || !this._transportFinished) return;

        const req = this._requestForRelease || this.req;
        Response.release(this);
        if (req) Request.release(req);
    }



    /**
     * Set a header (Proxy to raw response)
     */
    header(key, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(key, value);
        return this;
    }

    // Express-like aliases
    set(field, value) {
        if (field && typeof field === "object") {
            for (const [k, v] of Object.entries(field)) this.header(k, v);
            return this;
        }
        return this.header(field, value);
    }

    get(field) {
        return this.raw?.getHeader?.(field);
    }

    append(field, value) {
        if (!this.canSetHeaders()) return this;
        const prev = this.raw.getHeader(field);
        if (prev === undefined) return this.header(field, value);

        const next = Array.isArray(prev) ? prev.concat(value) : [prev].concat(value);
        this.raw.setHeader(field, next);
        return this;
    }

    type(contentType) {
        if (!contentType) return this;
        // If they passed "json" / "html" etc, keep it simple: just set it
        return this.header("Content-Type", contentType);
    }

    location(url) {
        return this.header("Location", url);
    }

    sendStatus(code) {
        this.status(code);
        const msg = STATUS_CODES[code] || String(code);
        return this.send(msg);
    }

    created(data = null) {
        this.status(201);
        return data == null ? this.end() : this.json(data);
    }

    accepted(data = null) {
        this.status(202);
        return data == null ? this.end() : this.json(data);
    }

    noContent() {
        this.status(204);
        return this.end();
    }

    problem(error = {}, status = null) {
        const code = status || error.status || error.statusCode || 500;
        const body = typeof error.toProblem === 'function'
            ? error.toProblem({ instance: this.req?.url })
            : {
                type: error.type || 'about:blank',
                title: error.title || STATUS_CODES[code] || 'HTTP Error',
                status: code,
                detail: error.message || String(error),
              };
        this.status(code);
        this.type('application/problem+json; charset=utf-8');
        return this.end(JSON.stringify(body));
    }

    cacheControl(value) {
        if (value && typeof value === 'object') {
            const parts = [];
            for (const [key, raw] of Object.entries(value)) {
                if (raw === false || raw == null) continue;
                const name = key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
                parts.push(raw === true ? name : `${name}=${raw}`);
            }
            return this.header('Cache-Control', parts.join(', '));
        }
        return this.header('Cache-Control', String(value));
    }

    etag(value, weak = false) {
        if (!value) return this;
        const raw = String(value);
        const tag = raw.startsWith('"') || raw.startsWith('W/') ? raw : `${weak ? 'W/' : ''}"${raw}"`;
        return this.header('ETag', tag);
    }

    vary(field) {
        const current = this.raw?.getHeader?.('Vary');
        const list = String(current || '').split(',').map((x) => x.trim()).filter(Boolean);
        const fields = Array.isArray(field) ? field : String(field).split(',');
        for (const f of fields) {
            const v = String(f).trim();
            if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
        }
        return this.header('Vary', list.join(', '));
    }

    cookie(name, value, options = {}) {
        return this.append('Set-Cookie', serializeCookie(name, value, options));
    }

    clearCookie(name, options = {}) {
        return this.cookie(name, '', { ...options, expires: new Date(0), maxAge: 0 });
    }

    async stream(readable, options = {}) {
        if (!this.isWritable()) return this;
        if (options.type) this.type(options.type);
        if (options.length != null) this.header('Content-Length', String(options.length));
        this.headersSent = true;
        await pipeline(readable, this.raw);
        return this;
    }

    async download(filePath, fileName = null, options = {}) {
        const stat = await fs.promises.stat(filePath);
        const name = fileName || path.basename(filePath);
        this.header('Content-Disposition', `attachment; filename="${String(name).replace(/"/g, '')}"`);
        this.header('Content-Length', String(stat.size));
        if (options.type) this.type(options.type);
        return this.stream(fs.createReadStream(filePath), { length: stat.size });
    }



    /**
     * Set the HTTP status code
     */
    status(code) {
        this.statusCode = code;
        return this; // Allow chaining like .status(404).json(...)
    }

    /**
     * Send a response (HTML, String, or Buffer)
     * 👇 THIS WAS MISSING
     */
    send(body) {
        // If it's an object/array, treat as JSON automatically
        if (typeof body === 'object' && !Buffer.isBuffer(body)) {
            return this.json(body);
        }

        // Default to HTML if content-type not already set
        if (!this.getHeader('Content-Type')) {
            this.header('Content-Type', 'text/html; charset=utf-8');
        }

        return this.end(body);
    }

    /**
     * Send a JSON response
     */
    json(data) {
        this.header('Content-Type', 'application/json');
        this.end(JSON.stringify(data));
        return this;
    }

    _buildViewData(data = {}) {
        const base = (data && typeof data === 'object' && !Array.isArray(data))
            ? data
            : Object.create(null);

               const rawUser = this.req.user || null;
        const user = sanitizeViewUser(rawUser);
        const guard = this.req.guard || null;
        const viaRemember =
            typeof this.req.auth?.viaRemember === "function"
                ? this.req.auth.viaRemember()
                : false;

        return {
            ...base,

            errors: this.req.session ? (this.req.session.flash("errors") || {}) : {},
            old: this.req.session ? (this.req.session.flash("old") || {}) : {},

            // Safe, globally available view user.
            user,

            // Laravel-like auth context for layouts, nav bars, components, and Live views.
            auth: {
                check: !!rawUser,
                guest: !rawUser,
                id: authViewId(rawUser),
                guard,
                viaRemember,
            },

            // Internal alias for framework/runtime use.
            __auth: {
                check: !!rawUser,
                guest: !rawUser,
                id: authViewId(rawUser),
                guard,
                viaRemember,
                user,
            },
        };
    }

    _applyHtmlResponseDefaults() {
        this.header("Content-Type", "text/html; charset=utf-8");

        // Back-compat: older RawNode views expected a permissive default CSP.
        // Production security middleware must be allowed to win, so never overwrite
        // an existing CSP / report-only CSP header.
        if (!this.getHeader("Content-Security-Policy") && !this.getHeader("Content-Security-Policy-Report-Only")) {
            this.header(
                "Content-Security-Policy",
                "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; " +
                "script-src * 'unsafe-inline' 'unsafe-eval'; " +
                "connect-src * 'unsafe-inline'; " +
                "img-src * data: blob: 'unsafe-inline'; " +
                "frame-src *; " +
                "style-src * 'unsafe-inline';"
            );
        }

        return this;
    }

    async markdown(viewName, data = {}, options = {}) {
        const view = this.app.resolve("view");
        const content = await view.markdown(viewName, this._buildViewData(data), options);
        if (!this.isWritable()) return this;

        this.header("Content-Type", "text/markdown; charset=utf-8");
        this.end(content);
        return this;
    }

    async docs(viewName, data = {}, options = {}) {
        const view = this.app.resolve('view');
        const sharedData = this._buildViewData(data);
        const requestInfo = detectSdspaRequest(this.req);
        let html = await view.renderDocs(viewName, sharedData, options);

        if (!this.isWritable()) return this;

        const manager = resolveCanonicalSdspa(this.app);
        if (manager && options.sdspa !== false) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'docs',
                options: sdspaRenderOptions(this.req, this, sharedData, { ...options, sdspa: true }, viewName),
            });
        } else if (requestInfo.enabled) {
            const source = String(html || '');
            const match = (pattern, fallback = '') => {
                const result = source.match(pattern);
                return result?.[1] ? String(result[1]).trim() : fallback;
            };
            const meta = {
                target: options.sdspaTarget || '#app',
                layoutTarget: options.sdspaLayoutTarget || '#rn-docs-layout',
                layout: match(/data-rn-layout-key=["']([^"']+)["']/i)
                    || match(/data-rn-layout=["']([^"']+)["']/i)
                    || String(options.sdspaLayoutKey || 'rawnode.docs.vuexy.vertical'),
                morph: options.morph === true,
                preserveScroll: options.preserveScroll !== false,
                titleStrategy: options.titleStrategy || 'server',
                title: match(/<title[^>]*>([\s\S]*?)<\/title>/i),
                regions: Array.isArray(options.sdspaRegions) ? options.sdspaRegions : ['#layout-menu'],

                // pageModules: Array.isArray(options.pageModules)
                //     ? options.pageModules
                //     : match(/data-rn-page-modules=["']([^"']+)["']/i, 'docs').split(',').map((entry) => entry.trim()).filter(Boolean),
                    pageModules: Array.isArray(options.pageModules)
                    ? options.pageModules
                    : match(/data-rn-page-modules=["']([^"']+)["']/i, '').split(',').map((entry) => entry.trim()).filter(Boolean),


                build: String(options.sdspaBuild || sharedData?.docsShellBuild || match(/data-rn-docs-shell-build=["']([^"']+)["']/i) || process.env.DOCS_SHELL_BUILD || '').trim(),
                trace: String(this.req?.id || this.req?.requestId || this.req?.context?.requestId || '').trim(),
                url: this.req?.url || null,
                accepted: true,
            };
            setSdspaHeaders(this, meta);
            this.header('Cache-Control', 'private, no-store, max-age=0');
            html = toSdspaPayload(html, { meta });
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }





   


    /**
     * Render and send a RawNode Universal View through the canonical HTTP
     * response lifecycle.
     *
     * RawNode View remains transport-independent and returns a structured
     * Universal View result. RawNode Routes owns the HTTP adaptation: request
     * view data, cancellation, CSP nonce propagation, protocol headers, SDSPA
     * conversion, HTML defaults, and response finalization.
     */
    async renderUniversal(viewName, data = {}, renderOptions = {}) {
        if (!this.isWritable()) return this;

        const sharedData = this._buildViewData(data);
        const options = prepareUniversalViewOptions(
            this.req,
            this,
            renderOptions,
        );
        const renderer = resolveUniversalViewRenderer(this.app);
        const result = await renderer.render(
            viewName,
            sharedData,
            options,
        );

        if (!this.isWritable()) return this;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data: sharedData,
            renderOptions: options,
            rendererSource: renderer.source,
        });
    }

    /**
     * Send a pre-rendered RawNode Universal View result through RawNode HTTP.
     *
     * Most controllers should call renderUniversal(). This lower-level native
     * method is useful for cached results, decorators, tests, and pipelines that
     * intentionally render before selecting the transport.
     */
    async sendUniversalView(result, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? options
            : {};
        const {
            viewName = supplied.view || null,
            data = Object.create(null),
            renderOptions = null,
            rendererSource = 'pre-rendered',
            ...responseOptions
        } = supplied;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data,
            renderOptions: renderOptions && typeof renderOptions === 'object'
                ? renderOptions
                : responseOptions,
            rendererSource,
        });
    }

    /** Alias for sendUniversalView(). */
    sendUniversal(result, options = {}) {
        return this.sendUniversalView(result, options);
    }

    async _sendUniversalViewResult(result, context = {}) {
        if (!this.isWritable()) return this;

        const descriptorView = result?.descriptor?.view || null;
        const viewName = context.viewName || descriptorView || null;
        const universal = normalizeUniversalViewResult(result, viewName);
        const sharedData = context.data
            && typeof context.data === 'object'
            && !Array.isArray(context.data)
                ? context.data
                : Object.create(null);
        const renderOptions = context.renderOptions
            && typeof context.renderOptions === 'object'
            && !Array.isArray(context.renderOptions)
                ? context.renderOptions
                : {};
        const rendererSource = context.rendererSource || 'pre-rendered';

        this.locals.__rnUniversalView = universalResponseSnapshot(
            universal,
            viewName,
            rendererSource,
        );

        let html = universal.html;
        const requestInfo = detectSdspaRequest(this.req);
        const manager = resolveCanonicalSdspa(this.app);
        const sdspaOptions = universalSdspaOptions(renderOptions, universal);

        if (manager && shouldUseCanonicalSdspa(this.req, this, sdspaOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'universal-view',
                options: sdspaRenderOptions(
                    this.req,
                    this,
                    sharedData,
                    sdspaOptions,
                    viewName,
                ),
                universal,
                universalResult: universal,
            });
        } else if (requestInfo.enabled) {
            html = toSdspaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        if (typeof html !== 'string') {
            throw universalViewResponseError(
                'Universal View HTTP output must remain an HTML string after response transformation.',
                'HTTP_UNIVERSAL_VIEW_OUTPUT_INVALID',
                {
                    viewName,
                    receivedType: typeof html,
                },
            );
        }

        // The final body may have been transformed by SDSPA. Never retain a
        // stale length computed before transformation, and never trust transport
        // ownership headers carried by a rendering result.
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        applyUniversalViewHeaders(this, universal.headers);

        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

        async render(viewName, data = {}, renderOptions = {}) {
        const view = this.app.resolve("view");
        const sharedData = this._buildViewData(data);

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

        } else {
            html = await view.render(viewName, sharedData);
            if (!this.isWritable()) return this;

        }

        if (!this.isWritable()) return this;

        const manager = resolveCanonicalSdspa(this.app);
        if (manager && shouldUseCanonicalSdspa(this.req, this, renderOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'view',
                options: sdspaRenderOptions(this.req, this, sharedData, renderOptions, viewName),
            });
        } else if (spaMode) {
            html = _toSpaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }


        async renderOLD(viewName, data = {}) {
        const view = this.app.resolve("view");
        const sharedData = this._buildViewData(data);

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        } else {
            html = await view.render(viewName, sharedData);
            if (!this.isWritable()) return this;

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

   
  
   

    /**
     * Redirect to a new URL
     */
    redirect(url) {
        this.status(302);
        this.header('Location', url);
        this.end(); 
        return this;
    }

    /**
     * Wrapper for the raw end() method.
     * This allows middleware (like Session) to "hook" into the response 
     * before it's actually sent to the client.
     */
    end(content, encoding) {
        const raw = this.raw;
        if (this.headersSent || !raw || this._released || this._aborted || raw.destroyed || raw.closed || raw.writableEnded) {
            return this;
        }
        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;

        // Calls the native Node.js end(), OR the monkey-patched version
        // if SessionMiddleware has overwritten it.
        return raw.end(content, encoding);
    }

    /**
     * Proxy 'writeHead'
     */
    writeHead(statusCode, headers) {
        if (!this.canSetHeaders()) return this;
        this._lastStatusCode = Number(statusCode) || this._lastStatusCode;
        return this.raw.writeHead(statusCode, headers);
    }
    
    /**
     * Proxy 'getHeader'
     */
    getHeader(name) {
        return this.raw?.getHeader?.(name);
    }

    /**
     * Proxy 'setHeader'
     */
    setHeader(name, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(name, value);
        return this;
    }


  static macro(name, fn) {
    if (!name || typeof fn !== 'function') throw new Error('Response.macro(name, fn) requires a function');
    const key = String(name);
    RES_MACROS.set(key, fn);
    Object.defineProperty(this.prototype, key, {
      configurable: true,
      writable: true,
      value: function responseMacro(...args) {
        return fn.apply(this, args);
      },
    });
    return this;
  }

  static hasMacro(name) {
    return RES_MACROS.has(String(name));
  }

  static flushMacros() {
    for (const key of RES_MACROS.keys()) delete this.prototype[key];
    RES_MACROS.clear();
    return this;
  }

      _reset(rawRes, app, req) {
    clearTransportOverrides(this);
    this._lease = (this._lease || 0) + 1;
    this.raw = rawRes;
    this.app = app;
    this.req = req;
    this.headersSent = false;
    this.locals = Object.create(null);
    this._pendingAsync = 0;
    this._transportSettled = false;
    this._transportFinished = false;
    this._aborted = false;
    this._released = false;
    this._requestForRelease = req || null;
    this._lastStatusCode = rawRes?.statusCode ?? 200;
    this._lastStatusMessage = rawRes?.statusMessage;
    return this;
  }

  static capture(rawRes, app, req) {
    const pooled = RES_POOL.pop();
    const res = pooled ? pooled._reset(rawRes, app, req) : new Response(rawRes, app, req);

    // Release only after transport completion AND all tracked async work settles.
    // Premature close is never pooled because callback-style work may still retain it.
    rawRes[RN_RES] = res;
    rawRes[RN_REQ] = req;
    rawRes.on("finish", finishFromRaw);
    rawRes.on("close", closeFromRaw);

    return res;
  }

  static release(res) {
    if (!res || res._released) return;
    res._released = true;
    clearTransportOverrides(res);
    res.raw = null;
    res.app = null;
    res.req = null;
    res.headersSent = true;
    res.locals = null;
    res._pendingAsync = 0;
    res._transportSettled = true;
    res._transportFinished = true;
    res._requestForRelease = null;

    if (RES_POOL.length < RES_POOL_MAX) RES_POOL.push(res);
  }

}


