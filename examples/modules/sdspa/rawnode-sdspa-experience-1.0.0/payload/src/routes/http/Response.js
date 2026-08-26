'use strict';

// src/http/Response.js

import { Request } from "./Request.js";
import { STATUS_CODES } from "node:http";
import fs from "node:fs";
import path from "node:path";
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
const RESETTABLE_TRANSPORT_METHODS = Object.freeze(["end", "write", "writeHead", "flushHeaders", "flush"]);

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
    const routeOptions = route?._sdspaOptions && typeof route._sdspaOptions === 'object'
        ? route._sdspaOptions
        : {};
    const embedded = sharedData?.__rnSdspaOptions && typeof sharedData.__rnSdspaOptions === 'object'
        ? sharedData.__rnSdspaOptions
        : (sharedData?.sdspaOptions && typeof sharedData.sdspaOptions === 'object' ? sharedData.sdspaOptions : {});
    const supplied = explicit && typeof explicit === 'object' ? explicit : {};
    const first = (...values) => values.find((value) => value !== undefined && value !== null);
    return {
        ...routeOptions,
        ...embedded,
        ...supplied,
        name: first(supplied.name, embedded.name, routeOptions.name, route?.name),
        view: first(supplied.view, embedded.view, routeOptions.view, viewName),
        pageId: first(supplied.pageId, embedded.pageId, routeOptions.pageId, meta.sdspaPage),
        application: first(supplied.application, supplied.appId, embedded.application, routeOptions.application, meta.sdspaApplication),
        shell: first(supplied.shell, embedded.shell, routeOptions.shell, meta.sdspaShell),
        description: first(supplied.description, embedded.description, routeOptions.description),
        authorize: first(supplied.authorize, embedded.authorize, routeOptions.authorize),
        props: first(supplied.props, embedded.props, routeOptions.props),
        layoutData: first(supplied.layoutData, embedded.layoutData, routeOptions.layoutData),
        menu: first(supplied.menu, embedded.menu, routeOptions.menu),
        pageDefinition: first(supplied.pageDefinition, embedded.pageDefinition, routeOptions.pageDefinition),
        requestOverrides: first(supplied.requestOverrides, embedded.requestOverrides, routeOptions.requestOverrides),
        target: first(supplied.target, supplied.sdspaTarget, embedded.target, routeOptions.target, meta.sdspaTarget),
        layoutTarget: first(supplied.layoutTarget, supplied.sdspaLayoutTarget, embedded.layoutTarget, routeOptions.layoutTarget, meta.sdspaLayoutTarget),
        layout: first(supplied.layout, supplied.sdspaLayout, embedded.layout, routeOptions.layout, meta.sdspaLayout),
        layoutVersion: first(supplied.layoutVersion, supplied.sdspaLayoutVersion, embedded.layoutVersion, routeOptions.layoutVersion, meta.sdspaLayoutVersion),
        layoutKey: first(supplied.layoutKey, supplied.layoutCompatibilityKey, supplied.sdspaLayoutKey, embedded.layoutKey, routeOptions.layoutKey, meta.sdspaLayoutKey),
        assets: first(supplied.assets, supplied.pageAssets, embedded.assets, routeOptions.assets, meta.sdspaAssets),
        modules: first(supplied.modules, supplied.pageModules, embedded.modules, routeOptions.modules, meta.sdspaModules),
        regions: first(supplied.regions, supplied.sdspaRegions, embedded.regions, routeOptions.regions, meta.sdspaRegions),
        buildId: first(supplied.buildId, supplied.build, supplied.sdspaBuild, embedded.buildId, routeOptions.buildId, meta.sdspaBuild),
        importMapBuildId: first(supplied.importMapBuildId, supplied.sdspaImportMapBuild, embedded.importMapBuildId, routeOptions.importMapBuildId, meta.sdspaImportMapBuild),
        importMapHash: first(supplied.importMapHash, supplied.sdspaImportMapHash, embedded.importMapHash, routeOptions.importMapHash, meta.sdspaImportMapHash),
        title: first(supplied.title, embedded.title, routeOptions.title),
        head: first(supplied.head, embedded.head, routeOptions.head),
        state: first(supplied.state, embedded.state, routeOptions.state),
        cache: first(supplied.cache, embedded.cache, routeOptions.cache),
        prefetch: first(supplied.prefetch, embedded.prefetch, routeOptions.prefetch),
        hydration: first(supplied.hydration, embedded.hydration, routeOptions.hydration),
        transition: first(supplied.transition, embedded.transition, routeOptions.transition),
        morph: first(supplied.morph, embedded.morph, routeOptions.morph),
        preserveScroll: first(supplied.preserveScroll, embedded.preserveScroll, routeOptions.preserveScroll),
        titleStrategy: first(supplied.titleStrategy, embedded.titleStrategy, routeOptions.titleStrategy),
        status: first(supplied.status, embedded.status, routeOptions.status, res?.statusCode),
        metadata: {
            ...(meta || {}),
            ...(routeOptions.metadata || routeOptions.meta || {}),
            ...(embedded.metadata || embedded.meta || {}),
            ...(supplied.metadata || supplied.meta || {}),
        },
    };
}

function shouldUseCanonicalSdspa(req, res, options = {}) {
    if (options.sdspa === false) return false;
    if (res?.locals?.__rnSdspaPage) return true;
    if (options.sdspa === true || options.serverSpa === true || options.liveSpa === true) return true;
    if (routeRecordOf(req, res)?.meta?.sdspa === true) return true;
    return detectSdspaRequest(req).enabled;
}

async function prepareCanonicalSdspaView(app, req, res, sharedData, explicit, viewName, integration) {
    const manager = resolveCanonicalSdspa(app);
    const options = sdspaRenderOptions(req, res, sharedData, explicit, viewName);

    if (!manager || !shouldUseCanonicalSdspa(req, res, options)) {
        return {
            manager,
            options,
            data: sharedData,
            effective: null,
            context: null,
        };
    }

    const route = routeRecordOf(req, res);
    const prepared = await manager.experience?.prepareView?.({
        req,
        res,
        route,
        routePath: route?.path || req?.url || '/',
        source: viewName,
        view: viewName,
        data: sharedData,
        options,
        integration,
    });

    if (!prepared) {
        return {
            manager,
            options,
            data: sharedData,
            effective: null,
            context: null,
        };
    }

    return {
        manager,
        options: prepared.options || options,
        data: prepared.data || sharedData,
        effective: prepared.effective || null,
        context: prepared.context || null,
    };
}

function looksLikeFullHtmlDocument(value) {
    return /(?:<!doctype\s+html\b|<html(?:\s|>))/i.test(String(value || ''));
}

async function renderViewWithSdspaShell(view, viewName, data, renderOptions, sdspaOptions, req) {
    let html = await view.render(viewName, data, renderOptions);
    const layout = sdspaOptions?.layout;

    if (
        !layout
        || layout === false
        || String(layout) === String(viewName)
        || looksLikeFullHtmlDocument(html)
    ) {
        return html;
    }

    const page = {
        id: sdspaOptions.pageId || sdspaOptions.name || String(viewName),
        title: sdspaOptions.title || data?.title || null,
        description: sdspaOptions.description || data?.description || null,
        url: req?.url || null,
        target: sdspaOptions.target || '#app',
        layoutTarget: sdspaOptions.layoutTarget || '#rn-layout',
        layout: String(layout),
    };

    return await view.render(
        String(layout),
        {
            ...(data && typeof data === 'object' && !Array.isArray(data) ? data : {}),
            slot: html,
            $slot: html,
            page,
            $page: page,
            sdspa: sdspaOptions,
            $sdspa: sdspaOptions,
            __rnSdspaOptions: sdspaOptions,
            request: req,
        },
        renderOptions,
    );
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

const RESPONSE_STREAM_DEFAULT_CHUNK_SIZE = 64 * 1024;
const RESPONSE_STREAM_MAX_CHUNK_SIZE = 16 * 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES = 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES = 4 * 1024 * 1024;
const RESPONSE_STREAM_HEADER_COUNT_LIMIT = 64;
const RESPONSE_STREAM_HEADER_BYTES_LIMIT = 64 * 1024;
const RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT = 256;
const RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT = 16 * 1024;
const RESPONSE_STREAM_BODY_MANAGED_HEADERS = new Set([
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
const RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS = new Set([
    'cacheControl',
    'chunkSize',
    'drainTimeoutMs',
    'encoding',
    'end',
    'flushHeaders',
    'headers',
    'heartbeatComment',
    'heartbeatMs',
    'ignoreClientAbort',
    'kind',
    'length',
    'map',
    'maxBytes',
    'maxChunks',
    'maxEventBytes',
    'maxRecordBytes',
    'onChunk',
    'replacer',
    'sdspa',
    'serialize',
    'status',
    'type',
    'yieldMicrotask',
]);

function streamResponseError(message, code, details = null, cause = null) {
    const error = new Error(String(message));
    error.name = 'ResponseStreamError';
    error.code = String(code || 'HTTP_RESPONSE_STREAM_ERROR');
    error.status = code === 'HTTP_CLIENT_ABORTED' ? 499 : 500;
    error.statusCode = error.status;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function streamInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= minimum && number <= maximum
        ? number
        : fallback;
}

function streamLimit(value, fallback = Infinity) {
    if (value === Infinity) return Infinity;
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    if (number <= 0) return Infinity;
    return Math.trunc(number);
}

function streamSignal(req, options = {}) {
    return options?.signal || req?.signal || null;
}

function throwIfStreamAborted(signal, phase = 'stream') {
    if (!signal?.aborted) return;
    if (signal.reason instanceof Error) throw signal.reason;
    throw streamResponseError(
        `HTTP response ${phase} was aborted.`,
        'HTTP_CLIENT_ABORTED',
        { phase, reason: signal.reason ?? null },
    );
}

function streamChunkBytes(chunk, encoding = 'utf8') {
    if (Buffer.isBuffer(chunk)) return chunk.length;
    if (chunk instanceof Uint8Array) return chunk.byteLength;
    return Buffer.byteLength(String(chunk ?? ''), encoding);
}

function normalizeStreamChunk(chunk) {
    if (chunk === undefined || chunk === null) return null;
    if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array || typeof chunk === 'string') return chunk;
    if (typeof chunk === 'number' || typeof chunk === 'bigint' || typeof chunk === 'boolean') return String(chunk);
    throw streamResponseError(
        'HTTP response stream chunks must be strings, Buffers, Uint8Arrays, or scalar values.',
        'HTTP_RESPONSE_STREAM_CHUNK_INVALID',
        { receivedType: typeof chunk },
    );
}

function splitStreamChunk(chunk, chunkSize, encoding = 'utf8') {
    if (!chunkSize || chunkSize === Infinity) return [chunk];
    if (Buffer.isBuffer(chunk)) {
        if (chunk.length <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.length; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.length, offset + chunkSize)));
        }
        return output;
    }
    if (chunk instanceof Uint8Array) {
        if (chunk.byteLength <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.byteLength; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.byteLength, offset + chunkSize)));
        }
        return output;
    }

    const text = String(chunk);
    if (Buffer.byteLength(text, encoding) <= chunkSize) return [text];

    // Slice through a Buffer so chunkSize remains a byte budget rather than a
    // UTF-16 code-unit approximation. StringDecoder is unnecessary here because
    // each Buffer slice is written as bytes and never decoded again.
    const bytes = Buffer.from(text, encoding);
    const output = [];
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        output.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)));
    }
    return output;
}

function normalizeResponseStreamHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw streamResponseError(
                `HTTP response stream header '${name}' has an unsupported value.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw streamResponseError(
                `HTTP response stream header '${name}' contains a line break.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT) {
            throw streamResponseError(
                `HTTP response stream header '${name}' exceeds the byte limit.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyResponseStreamHeaders(response, headers = {}) {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
        throw streamResponseError(
            'HTTP response stream headers must be an object.',
            'HTTP_RESPONSE_STREAM_HEADERS_INVALID',
        );
    }

    const entries = Object.entries(headers);
    if (entries.length > RESPONSE_STREAM_HEADER_COUNT_LIMIT) {
        throw streamResponseError(
            'HTTP response stream headers exceed the configured count limit.',
            'HTTP_RESPONSE_STREAM_HEADER_COUNT_LIMIT',
            { count: entries.length, max: RESPONSE_STREAM_HEADER_COUNT_LIMIT },
        );
    }

    let totalBytes = 0;
    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);
        if (!name || !HTTP_HEADER_NAME.test(name) || nameBytes > RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream produced an invalid header name.',
                'HTTP_RESPONSE_STREAM_HEADER_NAME_INVALID',
                { name, bytes: nameBytes, maxBytes: RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT },
            );
        }

        if (RESPONSE_STREAM_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            throw streamResponseError(
                `HTTP response stream header '${name}' is owned by the transport.`,
                'HTTP_RESPONSE_STREAM_HEADER_MANAGED',
                { name },
            );
        }

        const value = normalizeResponseStreamHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);
        totalBytes += nameBytes + valueBytes;
        if (totalBytes > RESPONSE_STREAM_HEADER_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream headers exceed the total byte limit.',
                'HTTP_RESPONSE_STREAM_HEADER_BYTES_LIMIT',
                { bytes: totalBytes, maxBytes: RESPONSE_STREAM_HEADER_BYTES_LIMIT },
            );
        }

        response.header(name, value);
    }
    return response;
}

function prepareResponseStream(response, options = {}, defaults = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};
    const signal = streamSignal(response.req, supplied);
    const chunkSize = streamInteger(
        supplied.chunkSize,
        streamInteger(defaults.chunkSize, RESPONSE_STREAM_DEFAULT_CHUNK_SIZE, 1, RESPONSE_STREAM_MAX_CHUNK_SIZE),
        1,
        RESPONSE_STREAM_MAX_CHUNK_SIZE,
    );
    const state = {
        kind: String(defaults.kind || supplied.kind || 'stream'),
        startedAt: Date.now(),
        chunks: 0,
        bytes: 0,
        ended: false,
        aborted: false,
        error: null,
    };

    if (supplied.status !== undefined && supplied.status !== null) response.status(supplied.status);
    if (supplied.headers !== undefined) applyResponseStreamHeaders(response, supplied.headers);
    if (supplied.cacheControl !== undefined) response.cacheControl(supplied.cacheControl);
    if (supplied.type || defaults.type) response.type(supplied.type || defaults.type);
    if (supplied.length !== undefined && supplied.length !== null) {
        const length = streamInteger(supplied.length, null, 0);
        if (length === null) {
            throw streamResponseError(
                'HTTP response stream length must be a non-negative safe integer.',
                'HTTP_RESPONSE_STREAM_LENGTH_INVALID',
                { length: supplied.length },
            );
        }
        response.header('Content-Length', String(length));
    }

    return {
        ...supplied,
        signal,
        chunkSize,
        maxBytes: streamLimit(supplied.maxBytes, streamLimit(defaults.maxBytes, Infinity)),
        maxChunks: streamLimit(supplied.maxChunks, streamLimit(defaults.maxChunks, Infinity)),
        drainTimeoutMs: streamInteger(supplied.drainTimeoutMs, streamInteger(defaults.drainTimeoutMs, 0, 0), 0),
        end: supplied.end !== false,
        yieldMicrotask: supplied.yieldMicrotask !== false,
        state,
    };
}

function streamSnapshot(state, extra = {}) {
    return Object.freeze({
        kind: state.kind,
        chunks: state.chunks,
        bytes: state.bytes,
        startedAt: state.startedAt,
        durationMs: Math.max(0, Date.now() - state.startedAt),
        ended: state.ended === true,
        aborted: state.aborted === true,
        error: state.error
            ? {
                name: state.error.name || 'Error',
                code: state.error.code || null,
                message: state.error.message || String(state.error),
              }
            : null,
        ...extra,
    });
}

function waitForResponseDrain(response, options = {}) {
    const raw = response.raw;
    if (!raw || raw.destroyed || raw.closed || raw.writableEnded) {
        throw streamResponseError(
            'HTTP response closed before backpressure was released.',
            'HTTP_RESPONSE_STREAM_CLOSED',
        );
    }

    const signal = options.signal || null;
    throwIfStreamAborted(signal, 'drain wait');

    return new Promise((resolve, reject) => {
        let timer = null;
        let settled = false;

        const cleanup = () => {
            raw.off?.('drain', onDrain);
            raw.off?.('error', onError);
            raw.off?.('close', onClose);
            signal?.removeEventListener?.('abort', onAbort);
            if (timer) clearTimeout(timer);
            timer = null;
        };
        const settle = (fn, value) => {
            if (settled) return;
            settled = true;
            cleanup();
            fn(value);
        };
        const onDrain = () => settle(resolve);
        const onError = (error) => settle(reject, error);
        const onClose = () => settle(
            reject,
            streamResponseError(
                'HTTP response closed before backpressure was released.',
                'HTTP_RESPONSE_STREAM_CLOSED',
            ),
        );
        const onAbort = () => settle(
            reject,
            signal?.reason instanceof Error
                ? signal.reason
                : streamResponseError('HTTP response stream was aborted.', 'HTTP_CLIENT_ABORTED'),
        );

        raw.once('drain', onDrain);
        raw.once('error', onError);
        raw.once('close', onClose);
        signal?.addEventListener?.('abort', onAbort, { once: true });

        if (options.drainTimeoutMs > 0) {
            timer = setTimeout(() => settle(
                reject,
                streamResponseError(
                    'HTTP response backpressure wait exceeded its deadline.',
                    'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                    { timeoutMs: options.drainTimeoutMs },
                ),
            ), options.drainTimeoutMs);

        }
    });
}

async function writeResponseStreamChunk(response, chunk, options, state) {
    throwIfStreamAborted(options.signal, 'write');
    const normalized = normalizeStreamChunk(chunk);
    if (normalized === null || normalized === '') return response;

    const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
    if (state.chunks + 1 > options.maxChunks) {
        throw streamResponseError(
            'HTTP response stream exceeded its chunk limit.',
            'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
            { chunks: state.chunks + 1, maxChunks: options.maxChunks },
        );
    }
    if (state.bytes + bytes > options.maxBytes) {
        throw streamResponseError(
            'HTTP response stream exceeded its byte limit.',
            'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
            { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
        );
    }

    const writable = response.write(normalized, options.encoding);
    state.chunks++;
    state.bytes += bytes;

    if (typeof options.onChunk === 'function') {
        await options.onChunk(normalized, {
            index: state.chunks - 1,
            bytes,
            totalBytes: state.bytes,
            signal: options.signal,
        });
    }

    if (writable === false) await waitForResponseDrain(response, options);
    return response;
}

async function resolveStreamSource(source, context = {}) {
    let value = source;
    if (typeof value === 'function') value = value(context);
    if (isThenable(value)) value = await value;
    return value;
}

async function* iterateResponseSource(source, options = {}) {
    const resolved = await resolveStreamSource(source, {
        signal: options.signal || null,
        response: options.response || null,
        request: options.response?.req || null,
    });

    if (resolved === undefined || resolved === null) return;
    if (typeof resolved === 'string' || Buffer.isBuffer(resolved) || resolved instanceof Uint8Array) {
        yield resolved;
        return;
    }
    if (typeof resolved[Symbol.asyncIterator] === 'function') {
        yield* resolved;
        return;
    }
    if (typeof resolved[Symbol.iterator] === 'function') {
        yield* resolved;
        return;
    }

    throw streamResponseError(
        'HTTP response stream source must be a scalar chunk, Iterable, AsyncIterable, Promise, or source factory.',
        'HTTP_RESPONSE_STREAM_SOURCE_INVALID',
        { receivedType: typeof resolved },
    );
}

function disposeResponseStreamSource(source, error = null) {
    if (!source) return;
    try {
        if (typeof source.destroy === 'function' && !source.destroyed) source.destroy(error || undefined);
        else if (typeof source.return === 'function') void source.return();
        else if (typeof source.close === 'function') void source.close();
    } catch {}
}

function responseStreamWriter(response, options, state) {
    const raw = response.raw;
    const listeners = new Map();
    let drainTimer = null;
    let drainErrorListener = null;

    const clearDrainTimer = () => {
        if (drainTimer) clearTimeout(drainTimer);
        drainTimer = null;
    };
    const remember = (event, listener, wrapped) => {
        let eventListeners = listeners.get(event);
        if (!eventListeners) {
            eventListeners = new Map();
            listeners.set(event, eventListeners);
        }
        eventListeners.set(listener, wrapped);
        return wrapped;
    };
    const forget = (event, listener) => {
        const eventListeners = listeners.get(event);
        const wrapped = eventListeners?.get(listener) || listener;
        eventListeners?.delete(listener);
        if (eventListeners?.size === 0) listeners.delete(event);
        return wrapped;
    };
    const armDrainDeadline = () => {
        clearDrainTimer();
        if (!(options.drainTimeoutMs > 0)) return;
        drainTimer = setTimeout(() => {
            drainTimer = null;
            const error = streamResponseError(
                'RawNode View stream backpressure wait exceeded its deadline.',
                'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                { timeoutMs: options.drainTimeoutMs, kind: 'view' },
            );
            if (typeof drainErrorListener === 'function') drainErrorListener(error);
            else if (!raw?.destroyed) raw?.destroy?.(error);
        }, options.drainTimeoutMs);

    };

    return {
        write(chunk) {
            const normalized = normalizeStreamChunk(chunk);
            if (normalized === null || normalized === '') return true;
            const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
            if (state.chunks + 1 > options.maxChunks) {
                throw streamResponseError(
                    'HTTP response stream exceeded its chunk limit.',
                    'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
                    { chunks: state.chunks + 1, maxChunks: options.maxChunks },
                );
            }
            if (state.bytes + bytes > options.maxBytes) {
                throw streamResponseError(
                    'HTTP response stream exceeded its byte limit.',
                    'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
                    { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
                );
            }
            const writable = response.write(normalized, options.encoding);
            state.chunks++;
            state.bytes += bytes;
            return writable;
        },
        once(event, listener) {
            if (!raw?.once || typeof listener !== 'function') return this;
            if (event === 'error') drainErrorListener = listener;
            const wrapped = remember(event, listener, (...args) => {
                if (event === 'drain' || event === 'error' || event === 'close') clearDrainTimer();
                if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
                forget(event, listener);
                listener(...args);
            });
            raw.once(event, wrapped);
            if (event === 'drain') armDrainDeadline();
            return this;
        },
        on(event, listener) {
            if (!raw?.on || typeof listener !== 'function') return this;
            raw.on(event, remember(event, listener, listener));
            return this;
        },
        off(event, listener) {
            raw?.off?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        removeListener(event, listener) {
            raw?.removeListener?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        end(chunk, encoding) { clearDrainTimer(); return response.end(chunk, encoding); },
        get destroyed() { return !raw || raw.destroyed === true; },
        get writableEnded() { return !raw || raw.writableEnded === true; },
    };
}

function viewStreamOptions(options = {}) {
    const render = options.render && typeof options.render === 'object' && !Array.isArray(options.render)
        ? { ...options.render }
        : Object.fromEntries(
            Object.entries(options).filter(([key]) => !RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS.has(key)),
        );
    if (!hasOwn(render, 'signal') && options.signal) render.signal = options.signal;
    return render;
}

function safeJsonLine(value, options = {}) {
    const replacer = typeof options.replacer === 'function'
        ? options.replacer
        : (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry;
    const json = JSON.stringify(value, replacer);
    if (json === undefined) {
        throw streamResponseError(
            'NDJSON records must be JSON-serializable.',
            'HTTP_NDJSON_RECORD_INVALID',
        );
    }
    const line = `${json}\n`;
    const bytes = Buffer.byteLength(line);
    const maxBytes = streamLimit(options.maxRecordBytes, RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'NDJSON record exceeds its byte limit.',
            'HTTP_NDJSON_RECORD_LIMIT',
            { bytes, maxBytes },
        );
    }
    return line;
}

function normalizeSseField(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const text = String(value);
    if (/\r|\n/.test(text)) {
        throw streamResponseError(
            `SSE ${field} cannot contain a line break.`,
            'HTTP_SSE_FIELD_INVALID',
            { field },
        );
    }
    return text;
}

function formatSseEvent(input, options = {}) {
    const event = input && typeof input === 'object' && !Array.isArray(input)
        ? input
        : { data: input };
    const lines = [];

    if (event.comment !== undefined && event.comment !== null) {
        for (const line of String(event.comment).split(/\r?\n/)) lines.push(`: ${line}`);
    }

    const id = normalizeSseField(event.id, 'id');
    const name = normalizeSseField(event.event ?? event.type, 'event');
    if (id !== null) lines.push(`id: ${id}`);
    if (name !== null) lines.push(`event: ${name}`);

    if (event.retry !== undefined && event.retry !== null) {
        const retry = streamInteger(event.retry, null, 0);
        if (retry === null) {
            throw streamResponseError(
                'SSE retry must be a non-negative safe integer.',
                'HTTP_SSE_RETRY_INVALID',
                { retry: event.retry },
            );
        }
        lines.push(`retry: ${retry}`);
    }

    if (event.data !== undefined) {
        let data = event.data;
        if (typeof data !== 'string') {
            const serialize = typeof options.serialize === 'function'
                ? options.serialize
                : (value) => JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry);
            data = serialize(data);
        }
        if (data === undefined) data = 'null';
        for (const line of String(data).split(/\r?\n/)) lines.push(`data: ${line}`);
    }

    if (!lines.length) lines.push(':');
    const frame = `${lines.join('\n')}\n\n`;
    const bytes = Buffer.byteLength(frame);
    const maxBytes = streamLimit(options.maxEventBytes, RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'SSE event exceeds its byte limit.',
            'HTTP_SSE_EVENT_LIMIT',
            { bytes, maxBytes },
        );
    }
    return frame;
}

function createSseChannel(response, options, state) {
    let tail = Promise.resolve();
    let closed = false;
    const enqueue = (frame) => {
        if (closed) {
            return Promise.reject(streamResponseError('SSE channel is closed.', 'HTTP_SSE_CHANNEL_CLOSED'));
        }
        tail = tail.then(() => writeResponseStreamChunk(response, frame, options, state));
        return tail;
    };

    const channel = {
        signal: options.signal || null,
        get closed() { return closed || !response.isWritable(); },
        send(event) { return enqueue(formatSseEvent(event, options)); },
        event(name, data, metadata = {}) { return channel.send({ ...metadata, event: name, data }); },
        comment(value = 'heartbeat') { return enqueue(formatSseEvent({ comment: value }, options)); },
        retry(milliseconds) { return enqueue(formatSseEvent({ retry: milliseconds }, options)); },
        flush() { response.flush(); return tail; },
        async drain() { await tail; return channel; },
        async untilClosed() {
            if (channel.closed || options.signal?.aborted) return channel;
            await new Promise((resolve) => {
                const raw = response.raw;
                const done = () => {
                    raw?.off?.('close', done);
                    raw?.off?.('finish', done);
                    options.signal?.removeEventListener?.('abort', done);
                    resolve();
                };
                raw?.once?.('close', done);
                raw?.once?.('finish', done);
                options.signal?.addEventListener?.('abort', done, { once: true });
            });
            return channel;
        },
        close() { closed = true; return channel; },
    };

    return channel;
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

    /**
     * Write a response chunk through the RawNode Response abstraction.
     *
     * Session, compression, tracing, and other middleware may wrap this method
     * on the response instance. Native streaming APIs deliberately call this
     * method instead of writing directly to res.raw.
     */
    write(chunk, encoding, callback) {
        if (typeof encoding === 'function') {
            callback = encoding;
            encoding = undefined;
        }

        const raw = this.raw;
        if (!this.isWritable()) {
            const error = streamResponseError(
                'HTTP response is not writable.',
                this.isAborted() ? 'HTTP_CLIENT_ABORTED' : 'HTTP_RESPONSE_NOT_WRITABLE',
            );
            if (typeof callback === 'function') queueMicrotask(() => callback(error));
            return false;
        }

        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;
        return raw.write(chunk, encoding, callback);
    }

    /** Flush HTTP headers without ending the response. */
    flushHeaders() {
        if (!this.isWritable()) return this;
        this.headersSent = true;
        this._lastStatusCode = this.raw?.statusCode ?? this._lastStatusCode;
        this.raw?.flushHeaders?.();
        return this;
    }

    /** Flush middleware/compression output when available. */
    flush() {
        if (!this.isWritable()) return this;
        if (typeof this.raw?.flush === 'function') this.raw.flush();
        else if (!this.raw?.headersSent) this.flushHeaders();
        return this;
    }

    /** Write one chunk and wait for transport backpressure when necessary. */
    async writeChunk(chunk, options = {}) {
        const prepared = prepareResponseStream(this, {
            ...options,
            end: false,
        }, {
            kind: 'chunk',
        });
        const pieces = splitStreamChunk(
            normalizeStreamChunk(chunk),
            prepared.chunkSize,
            prepared.encoding || 'utf8',
        );
        for (const piece of pieces) {
            await writeResponseStreamChunk(this, piece, prepared, prepared.state);
        }
        this.locals.__rnStream = streamSnapshot(prepared.state);
        return this;
    }

    /**
     * Stream any scalar chunk, Iterable, AsyncIterable, Promise, or source
     * factory through the RawNode response lifecycle.
     */
    async streamIterable(source, options = {}) {
        if (!this.isWritable()) return this;
        const prepared = prepareResponseStream(this, options, {
            kind: options?.kind || 'iterable',
        });
        const state = prepared.state;
        const method = String(this.req?.method || this.req?.raw?.method || '').toUpperCase();

        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            if (method !== 'HEAD') {
                let index = 0;
                for await (let chunk of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    throwIfStreamAborted(prepared.signal, 'iteration');
                    if (typeof prepared.map === 'function') {
                        chunk = await prepared.map(chunk, index, {
                            signal: prepared.signal,
                            req: this.req,
                            res: this,
                        });
                    }
                    const normalized = normalizeStreamChunk(chunk);
                    if (normalized !== null && normalized !== '') {
                        const pieces = splitStreamChunk(
                            normalized,
                            prepared.chunkSize,
                            prepared.encoding || 'utf8',
                        );
                        for (const piece of pieces) {
                            await writeResponseStreamChunk(this, piece, prepared, state);
                        }
                    }
                    index++;
                    if (prepared.yieldMicrotask) await Promise.resolve();
                }
            } else {
                disposeResponseStreamSource(source);
            }

            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state);
            if (prepared.end) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state);
            disposeResponseStreamSource(source, error);

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /**
     * Stream a Node Readable or any iterable source. This preserves the existing
     * res.stream() API while routing writes through middleware-aware Response
     * hooks instead of piping directly to the raw transport.
     */
    stream(readable, options = {}) {
        return this.streamIterable(readable, {
            ...options,
            kind: options?.kind || 'readable',
        });
    }

    /** Stream newline-delimited JSON without materializing the full document. */
    ndjson(records, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const userMap = typeof supplied.map === 'function' ? supplied.map : null;
        delete supplied.map;

        if (supplied.cacheControl === undefined) supplied.cacheControl = 'no-store';
        if (supplied.headers === undefined) supplied.headers = {};
        if (supplied.headers['X-Content-Type-Options'] === undefined
            && supplied.headers['x-content-type-options'] === undefined) {
            supplied.headers['X-Content-Type-Options'] = 'nosniff';
        }

        return this.streamIterable(records, {
            ...supplied,
            kind: 'ndjson',
            type: supplied.type || 'application/x-ndjson; charset=utf-8',
            chunkSize: supplied.chunkSize || RESPONSE_STREAM_DEFAULT_CHUNK_SIZE,
            map: async (record, index, context) => {
                const value = userMap ? await userMap(record, index, context) : record;
                return safeJsonLine(value, supplied);
            },
        });
    }

    /** Aliases for ndjson(). */
    jsonLines(records, options = {}) {
        return this.ndjson(records, options);
    }

    streamJson(records, options = {}) {
        return this.ndjson(records, options);
    }

    /**
     * Send a standards-compliant Server-Sent Events response.
     *
     * The source may be an Iterable/AsyncIterable of events or a producer
     * function receiving a lifecycle-owned channel.
     */
    async sse(source, options = {}) {
        if (!this.isWritable()) return this;
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const headers = {
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            ...(supplied.headers || {}),
        };
        const prepared = prepareResponseStream(this, {
            ...supplied,
            headers,
            type: supplied.type || 'text/event-stream; charset=utf-8',
            flushHeaders: true,
            end: supplied.end !== false,
        }, {
            kind: 'sse',
        });
        const state = prepared.state;
        const channel = createSseChannel(this, prepared, state);
        let heartbeat = null;
        let cleanup = null;

        if (this.req?.raw?.httpVersionMajor === 1 && this.getHeader('Connection') === undefined) {
            this.header('Connection', 'keep-alive');
        }
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        this.flushHeaders();

        const heartbeatMs = streamInteger(supplied.heartbeatMs, 15_000, 0, 24 * 60 * 60 * 1000);
        if (heartbeatMs > 0) {
            heartbeat = setInterval(() => {
                if (channel.closed) return;
                void channel.comment(supplied.heartbeatComment || 'heartbeat').catch(() => {});
            }, heartbeatMs);
            heartbeat.unref?.();
        }

        try {
            if (typeof source === 'function') {
                const produced = await source(channel);
                if (typeof produced === 'function') cleanup = produced;
                else if (produced && typeof produced.dispose === 'function') cleanup = () => produced.dispose();
                else if (produced && (
                    typeof produced[Symbol.asyncIterator] === 'function'
                    || typeof produced[Symbol.iterator] === 'function'
                )) {
                    for await (const event of produced) await channel.send(event);
                }
            } else {
                for await (const event of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    await channel.send(event);
                }
            }

            await channel.drain();
            channel.close();
            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            if (prepared.end && this.isWritable()) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            channel.close();

            if (state.aborted && supplied.ignoreClientAbort !== false) return this;
            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        } finally {
            if (heartbeat) clearInterval(heartbeat);
            heartbeat = null;
            try { await cleanup?.(); } catch {}
        }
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

    async _resolveViewAuthState() {
        const req = this.req;
        if (!req) return null;

        let context = req.authContext || null;
        if (!context) {
            try {
                const resolved = this.app?.resolve?.('auth.context');
                if (resolved && typeof resolved.snapshot === 'function') context = resolved;
            } catch {}
        }

        if (!context) {
            try {
                const manager = this.app?.resolve?.('auth');
                if (manager && typeof manager.context === 'function') {
                    context = manager.context({
                        req,
                        request: req,
                        res: this,
                        response: this,
                        session: req.session || null,
                    }, { create: true });
                }
            } catch (error) {
                if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
                throw error;
            }
        }

        if (!context || typeof context.snapshot !== 'function') return null;
        try {
            context.attach?.(req, this);
            return await context.snapshot({ safe: true, resolve: true });
        } catch (error) {
            // A route that explicitly opted out of Session may still render a
            // public document. It has no session-auth identity by design.
            if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
            throw error;
        }
    }

    async _buildViewDataAsync(data = {}) {
        const authState = await this._resolveViewAuthState();
        return this._buildViewData(data, authState);
    }

    _buildViewData(data = {}, authState = null) {
        const base = (data && typeof data === 'object' && !Array.isArray(data))
            ? data
            : Object.create(null);

        const rawUser = this.req.user || null;
        const user = authState?.user ?? sanitizeViewUser(rawUser);
        const authenticated = typeof authState?.check === 'boolean' ? authState.check : !!rawUser;
        const guard = authState?.guard || this.req.guard || null;
        const viaRemember = typeof authState?.viaRemember === 'boolean'
            ? authState.viaRemember
            : (typeof this.req.auth?.viaRemember === 'function' ? !!this.req.auth.viaRemember() : false);
        const id = authState?.id ?? authViewId(rawUser);

        const auth = Object.freeze({
            user,
            check: authenticated,
            guest: !authenticated,
            id,
            guard,
            viaRemember,
            resolved: authState?.resolved ?? !!this.req.authContext,
            contextId: authState?.contextId || null,
            tenantId: authState?.tenantId || null,
            teamId: authState?.teamId || null,
        });

        return {
            ...base,

            errors: this.req.session ? (this.req.session.flash("errors") || {}) : {},
            old: this.req.session ? (this.req.session.flash("old") || {}) : {},

            // Safe, globally available view user.
            user,

            // Laravel-like auth context for layouts, nav bars, components,
            // streamed Views, Universal Views, docs, Markdown, and Live views.
            auth,

            // Internal alias for framework/runtime use.
            __auth: auth,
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
        const content = await view.markdown(viewName, await this._buildViewDataAsync(data), options);
        if (!this.isWritable()) return this;

        this.header("Content-Type", "text/markdown; charset=utf-8");
        this.end(content);
        return this;
    }

    async docs(viewName, data = {}, options = {}) {
        const view = this.app.resolve('view');
        let sharedData = await this._buildViewDataAsync(data);
        const requestInfo = detectSdspaRequest(this.req);
        const explicitOptions = options.sdspa === false
            ? options
            : { ...options, sdspa: true };
        const prepared = await prepareCanonicalSdspaView(
            this.app,
            this.req,
            this,
            sharedData,
            explicitOptions,
            viewName,
            'docs',
        );
        sharedData = prepared.data;
        const effectiveOptions = prepared.options;
        let html = await view.renderDocs(viewName, sharedData, effectiveOptions);

        if (!this.isWritable()) return this;

        if (prepared.manager && options.sdspa !== false) {
            html = await prepared.manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'docs',
                options: effectiveOptions,
            });
        } else if (requestInfo.enabled) {
            const source = String(html || '');
            const match = (pattern, fallback = '') => {
                const result = source.match(pattern);
                return result?.[1] ? String(result[1]).trim() : fallback;
            };
            const meta = {
                target: effectiveOptions.sdspaTarget || effectiveOptions.target || '#app',
                layoutTarget: effectiveOptions.sdspaLayoutTarget || effectiveOptions.layoutTarget || '#rn-docs-layout',
                layout: match(/data-rn-layout-key=["']([^"']+)["']/i)
                    || match(/data-rn-layout=["']([^"']+)["']/i)
                    || String(effectiveOptions.sdspaLayoutKey || effectiveOptions.layoutKey || 'rawnode.docs.vuexy.vertical'),
                morph: effectiveOptions.morph === true,
                preserveScroll: effectiveOptions.preserveScroll !== false,
                titleStrategy: effectiveOptions.titleStrategy || 'server',
                title: match(/<title[^>]*>([\s\S]*?)<\/title>/i),
                regions: Array.isArray(effectiveOptions.sdspaRegions)
                    ? effectiveOptions.sdspaRegions
                    : (Array.isArray(effectiveOptions.regions) ? effectiveOptions.regions : ['#layout-menu']),
                pageModules: Array.isArray(effectiveOptions.pageModules)
                    ? effectiveOptions.pageModules
                    : (Array.isArray(effectiveOptions.modules)
                        ? effectiveOptions.modules
                        : match(/data-rn-page-modules=["']([^"']+)["']/i, '').split(',').map((entry) => entry.trim()).filter(Boolean)),
                build: String(
                    effectiveOptions.sdspaBuild
                    || effectiveOptions.buildId
                    || sharedData?.docsShellBuild
                    || match(/data-rn-docs-shell-build=["']([^"']+)["']/i)
                    || process.env.DOCS_SHELL_BUILD
                    || ''
                ).trim(),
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
    /**
     * Render and stream an ordinary RawNode View through the native HTTP
     * response lifecycle.
     *
     * RawView.stream() currently performs a complete render before emitting
     * bounded chunks. This method adds request-aware data, middleware-aware
     * writes, cancellation, backpressure, HTML defaults, and deterministic
     * response finalization without changing the View engine contract.
     */
    async streamView(viewName, data = {}, options = {}) {
        if (!this.isWritable()) return this;

        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const signal = streamSignal(this.req, supplied);
        const shouldEnd = supplied.end !== false;
        const renderOptions = viewStreamOptions({
            ...supplied,
            signal,
        });
        const prepared = prepareResponseStream(this, {
            ...supplied,
            signal,
            end: false,
        }, {
            kind: 'view',
            type: 'text/html; charset=utf-8',
        });
        const state = prepared.state;

        // SDSPA transforms a complete document and owns page navigation. Preserve
        // its canonical semantics instead of emitting an untransformed partial
        // document. Callers may opt out explicitly with { sdspa: false }.
        if (supplied.sdspa !== false && shouldUseCanonicalSdspa(this.req, this, supplied)) {
            this.locals.__rnViewStream = Object.freeze({
                view: String(viewName),
                mode: 'render-fallback',
                reason: 'sdspa',
            });
            return await this.render(viewName, data, renderOptions);
        }

        const view = resolveResponseService(this.app, 'view');
        if (!view || typeof view.stream !== 'function') {
            throw streamResponseError(
                'RawNode View streaming is unavailable. Register ViewServiceProvider before calling res.streamView().',
                'HTTP_STREAM_VIEW_UNAVAILABLE',
                { viewName: String(viewName) },
            );
        }

        const sharedData = await this._buildViewDataAsync(data);
        const writer = responseStreamWriter(this, prepared, state);

        // Response-level headers are applied before the View starts. Existing
        // security middleware remains authoritative because _applyHtmlResponseDefaults()
        // never replaces a pre-existing CSP.
        this._applyHtmlResponseDefaults();
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            await view.stream(viewName, sharedData, writer, {
                chunkSize: prepared.chunkSize,
                drainTimeoutMs: prepared.drainTimeoutMs,
                end: false,
                render: renderOptions,
                signal,
                yieldMicrotask: prepared.yieldMicrotask,
            });

            throwIfStreamAborted(signal, 'view delivery');
            state.ended = shouldEnd;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;
            if (shouldEnd) this.end();
            return this;
        } catch (error) {
            state.aborted = signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /** Alias emphasizing the transport operation. */
    renderStream(viewName, data = {}, options = {}) {
        return this.streamView(viewName, data, options);
    }

    async renderUniversal(viewName, data = {}, renderOptions = {}) {
        if (!this.isWritable()) return this;

        const sharedData = await this._buildViewDataAsync(data);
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
        let sharedData = await this._buildViewDataAsync(data);
        const preparedSdspa = await prepareCanonicalSdspaView(
            this.app,
            this.req,
            this,
            sharedData,
            renderOptions,
            viewName,
            'view',
        );
        sharedData = preparedSdspa.data;
        const effectiveRenderOptions = preparedSdspa.options;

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
            html = await renderViewWithSdspaShell(
                view,
                viewName,
                sharedData,
                { compiler, hydrate: true },
                preparedSdspa.manager ? effectiveRenderOptions : null,
                this.req,
            );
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
            html = await renderViewWithSdspaShell(
                view,
                viewName,
                sharedData,
                null,
                preparedSdspa.manager ? effectiveRenderOptions : null,
                this.req,
            );
            if (!this.isWritable()) return this;

        }

        if (!this.isWritable()) return this;

        const manager = preparedSdspa.manager || resolveCanonicalSdspa(this.app);
        if (manager && shouldUseCanonicalSdspa(this.req, this, effectiveRenderOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'view',
                options: effectiveRenderOptions,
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
        const sharedData = await this._buildViewDataAsync(data);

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
        if (!raw || this._released || this._aborted || raw.destroyed || raw.closed || raw.writableEnded) {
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
