'use strict';

// src/submodules/middlewares/static-middleware/index.js

import fsp from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import mime from "../../../../../mime/index.js";

// --- Default MIME Types ---
const DEFAULT_MIME_TYPES = mime.types({ as: "object" });

// --- Constants & Patterns ---
const RE_HASHED_FILENAME = /\.[0-9a-f]{8,}\./i;
const ALREADY_COMPRESSED_EXTS = new Set([
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".zip", ".gz",
    ".br", ".woff", ".woff2", ".7z", ".rar", ".pdf", ".mp4", ".mp3",
    ".mov", ".ogg", ".mkv"
]);

// --- Helper Classes ---

class SimpleLRUCache {
    constructor(maxSize) {
        this.maxSize = maxSize;
        this.cache = new Map();
    }
    get(key) {
        const item = this.cache.get(key);
        if (item) {
            this.cache.delete(key);
            this.cache.set(key, item); // re-insert for LRU
        }
        return item;
    }
    set(key, value) {
        if (this.cache.size >= this.maxSize) {
            this.cache.delete(this.cache.keys().next().value);
        }
        this.cache.set(key, value);
    }
}

class ByteLRUCache {
    constructor({ maxBytes = 0, maxEntryBytes = 0, ttlMs = 0 } = {}) {
        this.maxBytes = maxBytes;
        this.maxEntryBytes = maxEntryBytes;
        this.ttlMs = ttlMs;
        this.cache = new Map();
        this.currentBytes = 0;
    }
    get(key) {
        const entry = this.cache.get(key);
        if (!entry) return undefined;
        if (entry.expiry && Date.now() > entry.expiry) {
            this.delete(key);
            return undefined;
        }
        return entry.value;
    }
    set(key, value, size) {
        if (this.maxBytes === 0 || size > this.maxEntryBytes) return false;
        while (this.currentBytes + size > this.maxBytes) {
            const firstKey = this.cache.keys().next().value;
            if (!firstKey) break;
            this.delete(firstKey);
        }
        this.cache.set(key, {
            value,
            size,
            expiry: this.ttlMs ? Date.now() + this.ttlMs : 0
        });
        this.currentBytes += size;
        return true;
    }
    delete(key) {
        const entry = this.cache.get(key);
        if (entry) {
            this.currentBytes -= entry.size;
            this.cache.delete(key);
        }
    }
}

class AsyncSemaphore {
    constructor(limit = 64) {
        this.limit = limit;
        this.active = 0;
        this.queue = [];
    }
    async acquire() {
        if (this.active < this.limit) {
            this.active++;
            return () => this.release();
        }
        return new Promise(resolve => this.queue.push(resolve))
            .then(() => () => this.release());
    }
    release() {
        this.active--;
        if (this.queue.length > 0) {
            this.active++;
            const next = this.queue.shift();
            next();
        }
    }
}

// --- Helper Functions ---

function parseMaxAge(value) {
    if (typeof value === "string") {
        const match = value.match(/^(\d+)\s*(ms|s|m|h|d|w|y)?$/i);
        if (!match) return 0;
        const num = parseInt(match[1], 10);
        const unit = match[2]?.toLowerCase() || "ms";
        const msPerUnit = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
        return num * (msPerUnit[unit] || 0);
    }
    return typeof value === "number" ? Math.max(0, value) : 0;
}

function generateETag(stats) {
    return `W/"${stats.size.toString(16)}-${stats.mtimeMs.toString(16)}"`;
}

function isConditionalGETMatch(req, etag, lastModifiedStr) {
    const ifNoneMatch = req.headers["if-none-match"];
    if (etag && ifNoneMatch) {
        return ifNoneMatch.trim() === "*" || ifNoneMatch.split(",").some(tag => tag.trim() === etag);
    }
    const ifModifiedSince = req.headers["if-modified-since"];
    if (lastModifiedStr && ifModifiedSince) {
        try {
            return new Date(lastModifiedStr).getTime() <= new Date(ifModifiedSince).getTime();
        } catch {}
    }
    return false;
}

function parseRangeHeader(rangeHeader, totalSize) {
    if (!rangeHeader || !rangeHeader.startsWith("bytes=") || totalSize === 0) return null;
    const parts = rangeHeader.substring(6).split("-");
    if (parts.length !== 2) return null;

    let start = parts[0] ? parseInt(parts[0], 10) : undefined;
    let end = parts[1] ? parseInt(parts[1], 10) : undefined;

    if (start === undefined && end !== undefined) {
        start = totalSize - end;
        end = totalSize - 1;
    } else if (start !== undefined && end === undefined) {
        end = totalSize - 1;
    }

    if (isNaN(start) || isNaN(end) || start > end || start < 0 || end >= totalSize) return null;
    return { start, end };
}

function normalizeAndValidatePath(originalUrl, prefix = null) {
    // FIX: Use modern URL API instead of deprecated url.parse
    const urlObj = new URL(originalUrl, 'http://localhost');
    let pathname = urlObj.pathname || "/";

    if (prefix) {
        if (pathname.startsWith(prefix)) pathname = pathname.slice(prefix.length) || "/";
    }

    // Decode safely
    try {
        pathname = decodeURIComponent(pathname);
    } catch {
        const err = new Error("Failed to decode URI");
        err.status = 400;
        throw err;
    }

    // Normalize and check for traversal
    if (pathname.includes('\0')) throw new Error("Null Byte");

    const posix = path.posix.normalize(pathname);
    if (posix.includes("..")) {
        const err = new Error("Forbidden");
        err.status = 403;
        throw err;
    }

    return { relativePath: posix.replace(/^\/+/, ""), pathname: posix };
}

function getContentTypeHeader(ext, mimeMap) {
    let type = mimeMap[ext] || "application/octet-stream";
    if (type.startsWith("text/") || type.includes("json") || type.includes("xml") || type.includes("javascript")) {
        if (!type.includes("charset=")) type += "; charset=utf-8";
    }
    return type;
}

function isCompressibleByType(ext, mimeMap) {
    if (ALREADY_COMPRESSED_EXTS.has(ext)) return false;
    const type = mimeMap[ext] || "";
    return /text|json|xml|javascript|wasm|svg/.test(type);
}

const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

async function computeStrongETagForPath(filePath) {
    const hash = createHash("sha256");
    const stream = fs.createReadStream(filePath);
    for await (const chunk of stream) hash.update(chunk);
    return `"${hash.digest("hex")}"`;
}

// --- Main Factory ---

function createStaticMiddleware(rootDir, opts = {}) {
    let cfgInput = {};
    if (typeof rootDir === "string" || Array.isArray(rootDir)) {
        cfgInput = { roots: Array.isArray(rootDir) ? rootDir : [rootDir], ...(opts || {}) };
    } else if (rootDir && typeof rootDir === "object") {
        cfgInput = rootDir;
    }

    const options = {
        roots: ["./public"],
        prefix: null,
        index: ["index.html"],
        extensions: false,
        dotfiles: "ignore",
        fallthrough: true,
        immutable: false,
        maxAge: 0,
        etag: "weak",
        lastModified: true,
        compress: { br: true, gzip: true },
        acceptRanges: true,
        memoryCache: { maxBytes: 0, maxEntryBytes: 0, ttlMs: 0 },
        statCacheTtlMs: 5_000,
        _fsConcurrency: 64,
        ...cfgInput,
    };

    options.index = options.index === false ? false : Array.isArray(options.index) ? options.index : [String(options.index || "index.html")];
    const resolvedRoots = options.roots.map((r) => path.resolve(r));
    const resolvedMimeTypes = { ...DEFAULT_MIME_TYPES, ...(options.mimeTypes || {}) };

    const cacheControlMaxAgeSec = typeof options.maxAge === "string"
        ? Math.floor(parseMaxAge(options.maxAge) / 1000)
        : Math.max(0, Number(options.maxAge) || 0);

    const fsSem = new AsyncSemaphore(options._fsConcurrency);
    const statCache = options.statCacheTtlMs > 0 ? new SimpleLRUCache(2048) : null;
    const memCache = options.memoryCache.maxBytes > 0 ? new ByteLRUCache(options.memoryCache) : null;

    // --- Core Logic ---

    async function statPath(absPath) {
        if (statCache) {
            const cached = statCache.get(absPath);
            if (cached) return cached;
        }

        const release = await fsSem.acquire();
        try {
            const stats = await fsp.stat(absPath);
            const meta = {
                stats,
                lastModifiedStr: options.lastModified ? stats.mtime.toUTCString() : null,
                etagRaw: null
            };
            if (statCache) statCache.set(absPath, meta);
            return meta;
        } finally {
            release();
        }
    }

    async function resolveFile(relativePath) {
        for (const root of resolvedRoots) {
            const abs = path.join(root, relativePath);
            try {
                let meta = await statPath(abs);
                if (meta.stats.isDirectory()) {
                    if (options.index) {
                        for (const idx of options.index) {
                            const idxPath = path.join(abs, idx);
                            try {
                                const m = await statPath(idxPath);
                                if (m.stats.isFile()) return { absPath: idxPath, meta: m };
                            } catch {}
                        }
                    }
                    continue;
                }
                if (meta.stats.isFile()) return { absPath: abs, meta };
            } catch (e) {
                if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
            }
        }
        return null;
    }

    // --- Middleware Handler ---

    const mw = async (req, res, next) => {
        const cleanupOnError = (err) => {
            if (options.fallthrough) return next(err);
            const status = err?.status || (err?.code === "ENOENT" ? 404 : 500);
            res.statusCode = status;
            res.end(status === 404 ? "Not Found" : "Internal Server Error");
        };

        if (req.method !== "GET" && req.method !== "HEAD") {
            if (options.fallthrough) return next();
            res.statusCode = 405;
            res.setHeader("Allow", "GET, HEAD");
            res.end("Method Not Allowed");
            return;
        }

        let relativePath;
        try {
            const info = normalizeAndValidatePath(req.originalUrl || req.url, options.prefix);
            relativePath = info.relativePath;
        } catch (e) {
            return cleanupOnError(e);
        }

        // Dotfile guard
        if (path.basename(relativePath).startsWith('.')) {
            if (options.dotfiles === "deny") return cleanupOnError({ status: 403 });
            if (options.dotfiles === "ignore") return cleanupOnError({ status: 404 });
        }

        try {
            const resolved = await resolveFile(relativePath);
            if (!resolved) return cleanupOnError({ status: 404 });

            const { absPath, meta } = resolved;
            const ext = path.extname(absPath).toLowerCase();

            // ETag generation
            if (!meta.etagRaw && options.etag !== "off") {
                meta.etagRaw = generateETag(meta.stats);
            }

            // Headers
            res.setHeader("Content-Type", getContentTypeHeader(ext, resolvedMimeTypes));
            if (options.lastModified && meta.lastModifiedStr) {
                res.setHeader("Last-Modified", meta.lastModifiedStr);
            }
            if (meta.etagRaw) {
                res.setHeader("ETag", meta.etagRaw);
            }
            if (cacheControlMaxAgeSec > 0) {
                let cc = `public, max-age=${cacheControlMaxAgeSec}`;
                if (options.immutable) cc += ", immutable";
                res.setHeader("Cache-Control", cc);
            }

            // Conditional GET
            if (isConditionalGETMatch(req, meta.etagRaw, meta.lastModifiedStr)) {
                res.statusCode = 304;
                res.end();
                return;
            }

            // HEAD
            if (req.method === "HEAD") {
                res.setHeader("Content-Length", String(meta.stats.size));
                res.end();
                return;
            }

            // Range Requests
            if (options.acceptRanges && req.headers.range) {
                const r = parseRangeHeader(req.headers.range, meta.stats.size);
                if (r) {
                    res.statusCode = 206;
                    res.setHeader("Content-Range", `bytes ${r.start}-${r.end}/${meta.stats.size}`);
                    res.setHeader("Content-Length", String(r.end - r.start + 1));
                    await pipeline(
                        fs.createReadStream(absPath, { start: r.start, end: r.end }),
                        res
                    );
                    return;
                }
            }

            // Full Send
            res.setHeader("Content-Length", String(meta.stats.size));
            await pipeline(fs.createReadStream(absPath), res);

        } catch (err) {
            cleanupOnError(err);
        }
    };

    return mw;
}

export default createStaticMiddleware;

export { createStaticMiddleware };
