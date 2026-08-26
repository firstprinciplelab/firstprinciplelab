//src/http/middleware/StaticFileMiddleware.js
"use strict";

import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import mime from "#mime";

/**
 * Highly-performant static file middleware:
 * - streaming (non-event-loop blocking)
 * - Safe path resolution (no traversal)
 * - ETag / Last-Modified / 304
 * - Range requests / 206
 * - Optional precompressed .br / .gz variants (Vary: Accept-Encoding)
 * - LRU metadata cache + inflight stat dedupe
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const DEFAULT_MAX_ENTRIES = 8192;
const DEFAULT_STAT_TTL_MS = 2_000;

// Heuristic: filenames with a content hash should be cached forever-ish
const FINGERPRINT_RE = /[._-][a-f0-9]{8,}\./i;

class LRUMap {
    constructor(limit = DEFAULT_MAX_ENTRIES) {
        this.limit = Math.max(0, limit | 0);
        this.map = new Map();
    }
    get(key) {
        const v = this.map.get(key);
        if (v === undefined) return undefined;
        // refresh recency
        this.map.delete(key);
        this.map.set(key, v);
        return v;
    }
    set(key, val) {
        if (this.limit === 0) return;
        if (this.map.has(key)) this.map.delete(key);
        this.map.set(key, val);
        if (this.map.size > this.limit) {
            const first = this.map.keys().next().value;
            this.map.delete(first);
        }
    }
    delete(key) {
        this.map.delete(key);
    }
}

// LRU cache that evicts by total bytes (for tiny hot assets).
class LRUBytes {
    constructor({ maxBytes = 0, maxEntries = 0 } = {}) {
        this.maxBytes = Number.isFinite(maxBytes) ? Math.max(0, Math.trunc(maxBytes)) : 0;
        this.maxEntries = Number.isFinite(maxEntries) ? Math.max(0, Math.trunc(maxEntries)) : 0;
        this.totalBytes = 0;
        this.map = new Map(); // key -> { buf, size }
    }

    get(key) {
        const rec = this.map.get(key);
        if (!rec) return null;
        this.map.delete(key);
        this.map.set(key, rec);
        return rec.buf;
    }

    set(key, buf) {
        if (!this.maxBytes) return;
        if (!buf || typeof buf.length !== "number") return;

        const size = Math.max(0, buf.length | 0);
        if (size === 0) return;
        if (size > this.maxBytes) return; // don't cache something bigger than the entire cache

        const prev = this.map.get(key);
        if (prev) {
            this.totalBytes -= prev.size;
            this.map.delete(key);
        }

        this.map.set(key, { buf, size });
        this.totalBytes += size;

        this._evict();
    }

    delete(key) {
        const rec = this.map.get(key);
        if (rec) this.totalBytes -= rec.size;
        this.map.delete(key);
    }

    _evict() {
        while (
            (this.maxEntries && this.map.size > this.maxEntries) ||
            (this.totalBytes > this.maxBytes)
        ) {
            const firstKey = this.map.keys().next().value;
            const rec = this.map.get(firstKey);
            if (rec) this.totalBytes -= rec.size;
            this.map.delete(firstKey);
        }
    }
}

// Normalize and apply URL prefix aliases (e.g. "/css" -> "/assets/css")
function normalizePrefix(p) {
    if (p == null) return null;
    let s = String(p);
    if (!s) return null;
    if (!s.startsWith("/")) s = "/" + s;
    s = path.posix.normalize(s);
    if (!s.startsWith("/")) s = "/" + s;
    if (s.length > 1 && s.endsWith("/")) s = s.slice(0, -1);
    return s;
}

function normalizeAliases(input) {
    if (!input) return [];
    const out = [];

    if (Array.isArray(input)) {
        for (let i = 0; i < input.length; i++) {
            const pair = input[i];
            if (!pair) continue;

            if (Array.isArray(pair)) {
                const from = normalizePrefix(pair[0]);
                const to = normalizePrefix(pair[1]);
                if (from && to && from !== "/") out.push({ from, to, len: from.length });
            } else if (typeof pair === "object") {
                for (const k of Object.keys(pair)) {
                    const from = normalizePrefix(k);
                    const to = normalizePrefix(pair[k]);
                    if (from && to && from !== "/") out.push({ from, to, len: from.length });
                }
            }
        }
    } else if (typeof input === "object") {
        for (const k of Object.keys(input)) {
            const from = normalizePrefix(k);
            const to = normalizePrefix(input[k]);
            if (from && to && from !== "/") out.push({ from, to, len: from.length });
        }
    }

    // Longest prefix first
    out.sort((a, b) => b.len - a.len);
    return out;
}

function applyAliases(urlPath, aliases) {
    if (!aliases || aliases.length === 0) return urlPath;
    const p = String(urlPath);

    for (let i = 0; i < aliases.length; i++) {
        const a = aliases[i];
        if (p === a.from) return a.to;
        if (p.startsWith(a.from + "/")) return a.to + p.slice(a.len);
    }

    return p;
}

function memKey(meta) {
    // Key changes automatically when file changes (mtime/size)
    return `${meta.filePath}\0${meta.size}\0${meta.mtimeMs}`;
}


function getRawRes(res) {
    return res && res.raw ? res.raw : res;
}

function setStatus(res, code) {
    if (res && typeof res.status === "function") return res.status(code);
    const out = getRawRes(res);
    if (out) out.statusCode = code;
    return res;
}

function setHeader(res, key, value) {
    if (value == null) return;
    if (res && typeof res.header === "function") {
        res.header(key, value);
        return;
    }
    const out = getRawRes(res);
    if (out && typeof out.setHeader === "function") out.setHeader(key, value);
}

function getResHeader(res, key) {
    if (res && typeof res.getHeader === "function") return res.getHeader(key);
    const out = getRawRes(res);
    if (out && typeof out.getHeader === "function") return out.getHeader(key);
    return undefined;
}

function appendVary(res, value) {
    const prev = getResHeader(res, "Vary");
    if (!prev) return setHeader(res, "Vary", value);
    const s = Array.isArray(prev) ? prev.join(",") : String(prev);
    const vLower = String(value).trim().toLowerCase();
    // avoid duplicates (case-insensitive)
    const parts = s.split(",").map((x) => x.trim().toLowerCase());
    for (let i = 0; i < parts.length; i++) if (parts[i] === vLower) return;
    setHeader(res, "Vary", s + ", " + value);
}

function getReqHeader(req, name) {
    if (!req) return undefined;
    if (typeof req.header === "function") return req.header(name);
    const raw = req.raw || req;
    const headers = raw && raw.headers ? raw.headers : req.headers;
    if (!headers) return undefined;
    return headers[String(name).toLowerCase()];
}

function hasFileExtension(urlPath) {
    const s = String(urlPath);
    const slash = s.lastIndexOf("/");
    const dot = s.lastIndexOf(".");
    return dot > slash;
}

function sanitizeUrlPath(input) {
    if (input == null) return null;
    let p = String(input);

    // strip query/hash (defensive; req.path() usually has no query)
    const q = p.indexOf("?");
    if (q !== -1) p = p.slice(0, q);
    const h = p.indexOf("#");
    if (h !== -1) p = p.slice(0, h);

    if (p === "") p = "/";

    // defend against windows backslashes in URLs
    if (p.indexOf("\\") !== -1) p = p.replace(/\\+/g, "/");

    if (p[0] !== "/") p = "/" + p;

    // decode %XX sequences (best-effort)
    try {
        p = decodeURIComponent(p);
    } catch (_) {
        try {
            p = decodeURI(p);
        } catch (_) {}
    }

    // null byte poison
    if (p.indexOf("\0") !== -1) return null;

    // normalize in URL-space (POSIX)
    return path.posix.normalize(p);
}

function isDotfilePath(urlPath) {
    // Allocation-light segment scanner.
    // Treat any segment beginning with "." as a dotfile, except ".well-known".
    const s = String(urlPath);
    let segStart = 1; // after leading "/"
    for (let i = 1; i <= s.length; i++) {
        const isSlash = i === s.length || s.charCodeAt(i) === 47; // "/"
        if (!isSlash) continue;

        const segLen = i - segStart;
        if (segLen > 0 && s.charCodeAt(segStart) === 46 /* "." */) {
            // allow ".well-known"
            if (!(segLen === 10 && s.slice(segStart, i) === ".well-known")) return true;
        }
        segStart = i + 1;
    }
    return false;
}

function isInsideRoot(fullPath, root) {
    return fullPath === root || fullPath.startsWith(root + path.sep);
}

function weakEtagFrom(size, mtimeMs) {
    const s = Number.isFinite(size) ? Math.max(0, Math.trunc(size)) : 0;
    const m = Number.isFinite(mtimeMs) ? Math.max(0, Math.trunc(mtimeMs)) : 0;
    return `W/"${s.toString(16)}-${m.toString(16)}"`;
}

function parseRange(rangeHeader, size) {
    if (!rangeHeader) return null;
    const s = String(rangeHeader).trim();
    if (!s.startsWith("bytes=")) return null;

    // only support first range for speed
    const spec = s.slice(6).split(",")[0].trim();
    const dash = spec.indexOf("-");
    if (dash === -1) return { invalid: true };

    const startStr = spec.slice(0, dash).trim();
    const endStr = spec.slice(dash + 1).trim();

    let start;
    let end;

    if (startStr === "") {
        // suffix: "-N" → last N bytes
        const suffix = parseInt(endStr, 10);
        if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
        if (suffix >= size) start = 0;
        else start = size - suffix;
        end = size - 1;
    } else {
        start = parseInt(startStr, 10);
        if (!Number.isFinite(start) || start < 0) return { invalid: true };
        if (endStr === "") end = size - 1;
        else {
            end = parseInt(endStr, 10);
            if (!Number.isFinite(end) || end < start) return { invalid: true };
            if (end >= size) end = size - 1;
        }
    }

    if (start >= size) return { unsatisfiable: true };
    return { start, end };
}

function ifNoneMatchHit(ifNoneMatch, etag) {
    if (!ifNoneMatch || !etag) return false;
    const s = String(ifNoneMatch).trim();
    if (s === "*") return true;
    const parts = s.split(",");
    const strong = etag.startsWith("W/") ? etag.slice(2) : etag;
    for (let i = 0; i < parts.length; i++) {
        const t = parts[i].trim();
        if (!t) continue;
        if (t === etag || t === strong) return true;
    }
    return false;
}

function isFresh(req, meta) {
    const inm = getReqHeader(req, "if-none-match");
    if (inm && ifNoneMatchHit(inm, meta.etag)) return true;

    const ims = getReqHeader(req, "if-modified-since");
    if (!ims) return false;

    const imsTime = Date.parse(String(ims));
    if (!Number.isFinite(imsTime)) return false;

    // mtimeMs is ms; IMS is typically seconds resolution, but <= is still correct enough
    return meta.mtimeMs <= imsTime;
}

function ifRangeAllows(req, meta) {
    const ifr = getReqHeader(req, "if-range");
    if (!ifr) return true;

    const s = String(ifr).trim();
    if (s.startsWith('"') || s.startsWith("W/")) {
        const strong = meta.etag && meta.etag.startsWith("W/") ? meta.etag.slice(2) : meta.etag;
        return s === meta.etag || s === strong;
    }

    const t = Date.parse(s);
    if (!Number.isFinite(t)) return false;
    return meta.mtimeMs <= t;
}

function defaultCacheControl(urlPath, { maxAgeSeconds, immutableMaxAgeSeconds } = {}) {
    const p = String(urlPath);
    if (FINGERPRINT_RE.test(p)) return `public, max-age=${immutableMaxAgeSeconds ?? ONE_YEAR_SECONDS}, immutable`;
    const maxAge = maxAgeSeconds ?? 0;
    return `public, max-age=${Math.max(0, maxAge | 0)}`;
}

function pickPreferredEncoding(acceptEncodingHeader) {
    // minimal parser; prefer br > gzip when present and not q=0
    if (!acceptEncodingHeader) return null;
    const s = String(acceptEncodingHeader).toLowerCase();
    if (s.includes("br") && !s.includes("br;q=0") && !s.includes("br; q=0")) return "br";
    if (s.includes("gzip") && !s.includes("gzip;q=0") && !s.includes("gzip; q=0")) return "gzip";
    return null;
}

export class StaticFileMiddleware {
    constructor(publicPath, options = {}) {
        this.publicPath = publicPath;

        // URL mount point (e.g. "/assets"); "/" means root
        this.mount = options.mount ? String(options.mount) : "/";
        if (!this.mount.startsWith("/")) this.mount = "/" + this.mount;
        if (this.mount.length > 1 && this.mount.endsWith("/")) this.mount = this.mount.slice(0, -1);

        // Optional directory index support
        this.index = options.index ? String(options.index) : null;

        // behavior
        this.fallthrough = options.fallthrough !== false;
        this.dotfiles = options.dotfiles || "ignore"; // "ignore" | "deny" | "allow"
        this.skipNoExt = options.skipNoExt !== false; // default true (fast path)

        // HTTP semantics
        this.enableEtag = options.etag !== false;
        this.enableLastModified = options.lastModified !== false;
        this.enableCacheControl = options.cacheControl !== false;

        this.maxAgeSeconds = Number.isFinite(options.maxAgeSeconds) ? options.maxAgeSeconds : 0;
        this.immutableMaxAgeSeconds = Number.isFinite(options.immutableMaxAgeSeconds) ? options.immutableMaxAgeSeconds : ONE_YEAR_SECONDS;

        // metadata cache
        const cacheMax = options.cacheMaxEntries ?? DEFAULT_MAX_ENTRIES;
        const ttl = options.statTtlMs ?? DEFAULT_STAT_TTL_MS;
        this._ttlMs = Math.max(0, ttl | 0);
        this._cache = new LRUMap(cacheMax);
        this._inflight = new Map(); // path -> Promise<meta|null>

        // precompressed assets
        // this.precompressed = options.precompressed !== false; // default true
        // this.setHeaders = typeof options.setHeaders === "function" ? options.setHeaders : null;

        // // Pre-resolve root once (avoid per-request path.resolve)
        // this._publicRoot = path.resolve(this.publicPath);

                // precompressed assets
        this.precompressed = options.precompressed !== false; // default true
        this.setHeaders = typeof options.setHeaders === "function" ? options.setHeaders : null;

        // URL prefix aliases (rewrite)
        this._aliases = normalizeAliases(options.aliases);

        // Tiny hot-file memory cache (optional; disabled by default)
        const memMaxBytes = Number.isFinite(options.memoryCacheMaxBytes)
            ? Math.max(0, Math.trunc(options.memoryCacheMaxBytes))
            : 0;

        const memMaxEntries = Number.isFinite(options.memoryCacheMaxEntries)
            ? Math.max(0, Math.trunc(options.memoryCacheMaxEntries))
            : 0;

        this._memMaxFileSizeBytes = Number.isFinite(options.memoryCacheMaxFileSizeBytes)
            ? Math.max(0, Math.trunc(options.memoryCacheMaxFileSizeBytes))
            : 64 * 1024; // default 64KB

        this._memCache = memMaxBytes
            ? new LRUBytes({ maxBytes: memMaxBytes, maxEntries: memMaxEntries || 2048 })
            : null;

        this._memInflight = new Map(); // cacheKey -> Promise<Buffer>

        // Pre-resolve root once (avoid per-request path.resolve)
        this._publicRoot = path.resolve(this.publicPath);

    }

    async handle(req, res, next) {
        const method = typeof req.method === "function" ? req.method() : req.method;
        if (method !== "GET" && method !== "HEAD") return next();

        const rawReqPath = typeof req.path === "function" ? req.path() : req.path;
        let urlPath = sanitizeUrlPath(rawReqPath);
        if (!urlPath) return next();

        // mount filtering + strip mount prefix from filesystem resolution
        if (this.mount !== "/") {
            if (urlPath === this.mount) urlPath = "/";
            else if (urlPath.startsWith(this.mount + "/")) urlPath = urlPath.slice(this.mount.length) || "/";
            else return next();
        }

                // alias rewriting (e.g. "/css/app.css" -> "/assets/css/app.css")
        if (this._aliases && this._aliases.length) {
            urlPath = applyAliases(urlPath, this._aliases);
        }


        // Fast path: if it doesn't look like a file (no extension in the last segment) skip disk
        if (this.skipNoExt && !hasFileExtension(urlPath)) return next();

        // dotfiles policy
        if (this.dotfiles !== "allow" && isDotfilePath(urlPath)) {
            if (this.dotfiles === "deny") {
                setStatus(res, 403);
                return getRawRes(res).end();
            }
            return next();
        }

        // directory index support
        if (this.index && urlPath.endsWith("/")) urlPath = urlPath + this.index;

        // resolve filesystem path safely
        const publicRoot = this._publicRoot;
        const filePath = path.resolve(publicRoot, "." + urlPath);
        if (!isInsideRoot(filePath, publicRoot)) return next();

        // stat + metadata (cached)
        const baseMeta = await this._getMeta(filePath);
        if (!baseMeta) {
            if (!this.fallthrough) {
                setStatus(res, 404);
                return getRawRes(res).end();
            }
            return next();
        }

        // Choose representation (.br/.gz) when available (compressible types only)
        let chosen = baseMeta;
        const acceptEnc = this.precompressed ? getReqHeader(req, "accept-encoding") : null;
        const preferredEnc = this.precompressed && baseMeta.compressible ? pickPreferredEncoding(acceptEnc) : null;

        if (preferredEnc === "br") {
            const br = await this._getVariant(baseMeta, "br");
            if (br) chosen = br;
        } else if (preferredEnc === "gzip") {
            const gz = await this._getVariant(baseMeta, "gz");
            if (gz) chosen = gz;
        }

        // 304 (only for full responses; ranges are handled separately)
        const rangeHeader = getReqHeader(req, "range");
        const wantsRange = !!rangeHeader;

        if (!wantsRange && (this.enableEtag || this.enableLastModified) && isFresh(req, chosen)) {
            setStatus(res, 304);
            this._applyCommonHeaders(req, res, urlPath, baseMeta, chosen);
            return getRawRes(res).end();
        }

        // Range support
        let range = null;
        if (wantsRange && ifRangeAllows(req, chosen)) {
            range = parseRange(rangeHeader, chosen.size);
            if (range && (range.invalid || range.unsatisfiable)) {
                setStatus(res, 416);
                setHeader(res, "Content-Range", `bytes */${chosen.size}`);
                this._applyCommonHeaders(req, res, urlPath, baseMeta, chosen);
                return getRawRes(res).end();
            }
        }

        if (range && range.start != null) {
            setStatus(res, 206);
            setHeader(res, "Content-Range", `bytes ${range.start}-${range.end}/${chosen.size}`);
            setHeader(res, "Content-Length", range.end - range.start + 1);
        } else {
            setStatus(res, 200);
            setHeader(res, "Content-Length", chosen.size);
        }

        // base headers + caching + encoding + optional custom header hook
        this._applyCommonHeaders(req, res, urlPath, baseMeta, chosen);

        if (this.setHeaders) {
            try {
                this.setHeaders({ urlPath, filePath: baseMeta.filePath, meta: baseMeta, chosen }, req, res);
            } catch (_) {
                // keep the hot path stable
            }
        }

        // if (method === "HEAD") return getRawRes(res).end();

        // // stream (non-blocking)
        // const out = getRawRes(res);
        // const rs = fs.createReadStream(chosen.filePath, range ? { start: range.start, end: range.end } : undefined);

        // try {
        //     return await pipeline(rs, out);
        // } catch (err) {
                if (method === "HEAD") return getRawRes(res).end();

        const out = getRawRes(res);

        // Optional: microcache tiny assets in memory (still async & non-blocking)
        if (this._memCache && chosen.size <= this._memMaxFileSizeBytes) {
            const key = memKey(chosen);

            // Fast hit
            const cached = this._memCache.get(key);
            if (cached) {
                if (range && range.start != null) {
                    return out.end(cached.subarray(range.start, range.end + 1));
                }
                return out.end(cached);
            }

            // Inflight dedupe
            let inflight = this._memInflight.get(key);
            if (!inflight) {
                inflight = fs.promises.readFile(chosen.filePath);
                this._memInflight.set(key, inflight);
            }

            let buf;
            try {
                buf = await inflight;
            } catch (err) {
                this._memInflight.delete(key);
                // File disappeared after stat — treat as fallthrough
                if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return next();
                return next(err);
            } finally {
                this._memInflight.delete(key);
            }

            // Cache + send
            if (buf && buf.length === chosen.size) this._memCache.set(key, buf);

            if (range && range.start != null) {
                return out.end(buf.subarray(range.start, range.end + 1));
            }
            return out.end(buf);
        }

        // stream (non-blocking)
        const rs = fs.createReadStream(
            chosen.filePath,
            range ? { start: range.start, end: range.end } : undefined
        );

        try {
            return await pipeline(rs, out);
        } catch (err) {

            const code = err && (err.code || err.name);

            // Common: client aborts. Don't bubble.
            if (code === "ERR_STREAM_PREMATURE_CLOSE" || code === "ECONNRESET") return;

            // File disappeared after stat — treat as fallthrough
            if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return next();

            return next(err);
        }
    }

    async _getMeta(filePath) {
        const now = Date.now();
        const cached = this._cache.get(filePath);
        if (cached && cached.expiresAt > now) return cached;

        const inflight = this._inflight.get(filePath);
        if (inflight) return inflight;

        const p = (async () => {
            let st;
            try {
                st = await fs.promises.stat(filePath);
            } catch (_) {
                this._cache.delete(filePath);
                return null;
            }
            if (!st.isFile()) return null;

            const type = mime.lookup(filePath) || "application/octet-stream";
            const headers = mime.headers.for(type); // Content-Type (with charset) + nosniff when needed
            const mtimeMs = st.mtimeMs || st.mtime.getTime();

            const meta = {
                filePath,
                size: st.size,
                mtimeMs,
                etag: this.enableEtag ? weakEtagFrom(st.size, mtimeMs) : null,
                lastModified: this.enableLastModified ? new Date(mtimeMs).toUTCString() : null,
                type,
                headers,
                compressible: mime.isCompressible(type),
                expiresAt: now + this._ttlMs,
                // variant cache slots (negative caching included)
                br: null,
                gz: null,
            };

            this._cache.set(filePath, meta);
            return meta;
        })();

        this._inflight.set(filePath, p);
        try {
            return await p;
        } finally {
            this._inflight.delete(filePath);
        }
    }

    async _getVariant(baseMeta, kind /* "br" | "gz" */) {
        if (!baseMeta || !baseMeta.compressible) return null;

        const slot = kind === "br" ? "br" : kind === "gz" ? "gz" : null;
        if (!slot) return null;

        const now = Date.now();
        const cached = baseMeta[slot];
        if (cached && cached.expiresAt > now) return cached.exists ? cached.meta : null;

        const variantPath = baseMeta.filePath + "." + (slot === "gz" ? "gz" : "br");

        const inflight = this._inflight.get(variantPath);
        if (inflight) {
            const v = await inflight;
            baseMeta[slot] = v ? { exists: true, meta: v, expiresAt: now + this._ttlMs } : { exists: false, meta: null, expiresAt: now + this._ttlMs };
            return v;
        }

        const p = (async () => {
            try {
                const st = await fs.promises.stat(variantPath);
                if (!st.isFile()) return null;

                const mtimeMs = st.mtimeMs || st.mtime.getTime();

                return {
                    // Keep base type/headers but swap the on-disk file representation
                    filePath: variantPath,
                    size: st.size,
                    mtimeMs,
                    etag: this.enableEtag ? weakEtagFrom(st.size, mtimeMs) : null,
                    lastModified: this.enableLastModified ? new Date(mtimeMs).toUTCString() : null,
                    contentEncoding: slot === "gz" ? "gzip" : "br",
                };
            } catch (_) {
                return null;
            }
        })();

        this._inflight.set(variantPath, p);

        let v;
        try {
            v = await p;
        } finally {
            this._inflight.delete(variantPath);
        }

        baseMeta[slot] = v ? { exists: true, meta: v, expiresAt: now + this._ttlMs } : { exists: false, meta: null, expiresAt: now + this._ttlMs };
        return v;
    }

    _applyCommonHeaders(req, res, urlPath, baseMeta, chosenMeta) {
        // Content-Type + nosniff (from original type, not from ".br"/".gz")
        if (baseMeta && baseMeta.headers) {
            for (const [k, v] of Object.entries(baseMeta.headers)) setHeader(res, k, v);
        } else {
            setHeader(res, "Content-Type", mime.contentType(urlPath) || "application/octet-stream");
        }

        setHeader(res, "Accept-Ranges", "bytes");

        if (this.enableEtag && chosenMeta && chosenMeta.etag) setHeader(res, "ETag", chosenMeta.etag);
        if (this.enableLastModified && chosenMeta && chosenMeta.lastModified) setHeader(res, "Last-Modified", chosenMeta.lastModified);

        // Precompressed representation headers
        if (chosenMeta && chosenMeta.contentEncoding) {
            setHeader(res, "Content-Encoding", chosenMeta.contentEncoding);
            appendVary(res, "Accept-Encoding");
        } else if (this.precompressed && baseMeta && baseMeta.compressible) {
            appendVary(res, "Accept-Encoding");
        }

        // Cache-Control (fingerprinted files → immutable caching)
        if (this.enableCacheControl) {
            setHeader(
                res,
                "Cache-Control",
                defaultCacheControl(urlPath, {
                    maxAgeSeconds: this.maxAgeSeconds,
                    immutableMaxAgeSeconds: this.immutableMaxAgeSeconds,
                })
            );
        }
    }
}
