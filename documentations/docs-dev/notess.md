this block :     // mount filtering + strip mount prefix from filesystem resolution     if (this.mount !== "/") {       if (urlPath === this.mount) urlPath = "/";       else if (urlPath.startsWith(this.mount + "/")) urlPath = urlPath.slice(this.mount.length) || "/";       else return next();     }      // alias rewriting (e.g. "/css/app.css" -> "/assets/css/app.css")     if (this._aliases && this._aliases.length) {       urlPath = applyAliases(urlPath, this._aliases);     } DOES NOT EXIST in our current StaticFileMiddleware .   This block:     this.maxAgeSeconds = Number.isFinite(options.maxAgeSeconds) ? options.maxAgeSeconds : 0;
this.immutableMaxAgeSeconds = Number.isFinite(options.immutableMaxAgeSeconds)
? options.immutableMaxAgeSeconds
: ONE_YEAR_SECONDS;

```
// metadata cache
const cacheMax = options.cacheMaxEntries ?? DEFAULT_MAX_ENTRIES;
const ttl = options.statTtlMs ?? DEFAULT_STAT_TTL_MS; DOEX NOT EXIST in our  StaticFileMiddleware. This block: function defaultCacheControl(urlPath, { maxAgeSeconds, immutableMaxAgeSeconds } = {}) {
```

const p = String(urlPath);
if (FINGERPRINT_RE.test(p)) return `public, max-age=${immutableMaxAgeSeconds ?? ONE_YEAR_SECONDS}, immutable`;
const maxAge = maxAgeSeconds ?? 0;
return `public, max-age=${Math.max(0, maxAge | 0)}`;
} DOES NOT EXIST in our current StaticFileMiddleware. 


PLEASE USE  THE src/http/middleware/StaticFileMiddleware.js, src/http/Kernel.js, and src/foundation/providers/ViewServiceProvider.js below and fix everything.

 Here is our current middleware class: //src/http/middleware/StaticFileMiddleware.js
"use strict";

import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import mime from "#mime";

/**

* StaticFileMiddleware (RawNode)
* * Fully async / non-blocking (streaming + pipeline backpressure)
* * Safe path resolution (no traversal)
* * Aliases (e.g. /css/* -> /assets/css/*)
* * ETag + If-None-Match, If-Modified-Since
* * Range requests (single range)
* * Precompressed sidecars (.br/.gz)
* * LRU stat cache + inflight dedupe
* * Optional in-memory microcache for tiny hot assets
    */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const FILE_LIKE_RE = //[^/]+.[a-z0-9]{1,10}$/i;
const FINGERPRINT_RE = /(?:.[a-f0-9]{8,}|-[a-f0-9]{8,})./i;

// ---------- small LRU helpers ----------
class LRUMap {
constructor(limit = 4096) {
this.limit = limit;
this.map = new Map();
}
get(k) {
const v = this.map.get(k);
if (v === undefined) return undefined;
this.map.delete(k);
this.map.set(k, v);
return v;
}
set(k, v) {
if (this.map.has(k)) this.map.delete(k);
this.map.set(k, v);
if (this.map.size > this.limit) {
const first = this.map.keys().next().value;
this.map.delete(first);
}
}
delete(k) {
this.map.delete(k);
}
clear() {
this.map.clear();
}
}

class LRUBytes {
constructor({ maxBytes = 0, maxEntries = 0 } = {}) {
this.maxBytes = Math.max(0, maxBytes | 0);
this.maxEntries = Math.max(0, maxEntries | 0);
this.bytes = 0;
this.map = new Map(); // key -> { buf, size, meta }
}
_enabled() {
return this.maxBytes > 0 && this.maxEntries > 0;
}
get(key) {
if (!this._enabled()) return undefined;
const v = this.map.get(key);
if (!v) return undefined;
this.map.delete(key);
this.map.set(key, v);
return v;
}
set(key, buf, meta) {
if (!this._enabled()) return;
const size = buf?.length || 0;
if (!size) return;
if (size > this.maxBytes) return;

```
	// evict if key exists
	if (this.map.has(key)) {
		const old = this.map.get(key);
		this.bytes -= old?.size || 0;
		this.map.delete(key);
	}

	// evict to fit
	while (this.map.size >= this.maxEntries || (this.bytes + size) > this.maxBytes) {
		const first = this.map.keys().next().value;
		const old = this.map.get(first);
		this.bytes -= old?.size || 0;
		this.map.delete(first);
	}

	this.map.set(key, { buf, size, meta });
	this.bytes += size;
}
```

}

// ---------- request/response helpers ----------
function getMethod(req) {
const m = req?.method ? (typeof req.method === "function" ? req.method() : req.method) : "GET";
return String(m || "GET").toUpperCase();
}
function getPath(req) {
// Prefer RawNode Request.path() (already strips query)
if (req?.path) return (typeof req.path === "function" ? req.path() : req.path) || "";
// Fallback to raw
if (req?.raw?.url) return String(req.raw.url).split("?")[0];
if (req?.url) return String(req.url).split("?")[0];
return "";
}
function getHeader(req, name) {
const key = String(name || "").toLowerCase();
const raw = req?.raw || req;
const h = req?.headers || raw?.headers || {};
return h[key];
}
function getRawRes(res) {
return res?.raw || res;
}
function setHeader(res, k, v) {
if (res?.setHeader) return res.setHeader(k, v);
const raw = getRawRes(res);
if (raw?.setHeader) return raw.setHeader(k, v);
if (res?.header) return res.header(k, v);
}
function setStatus(res, code) {
if (res?.status) return res.status(code);
const raw = getRawRes(res);
if (raw) raw.statusCode = code;
return res;
}
function end(res, body) {
if (res?.end) return res.end(body);
const raw = getRawRes(res);
return raw?.end?.(body);
}

// ---------- path helpers ----------
function normalizeMount(mount) {
const m = String(mount || "").trim();
if (!m || m === "/") return "/";
return (m.startsWith("/") ? m : `/${m}`).replace(//+$/, "");
}
function sanitizeUrlPath(urlPath) {
let p = String(urlPath || "");
// remove query/hash if any
const q = p.indexOf("?");
if (q >= 0) p = p.slice(0, q);
const h = p.indexOf("#");
if (h >= 0) p = p.slice(0, h);

```
// decode safely
try {
	p = decodeURIComponent(p);
} catch {
	// ignore decode errors; still treat as raw
}

// force leading slash
if (!p.startsWith("/")) p = "/" + p;

// normalize to prevent oddities
p = p.replace(/\\/g, "/");
p = path.posix.normalize(p);

return p;
```

}
function isInside(root, target) {
const rel = path.relative(root, target);
return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function normalizeAliases(aliases) {
if (!aliases) return null;

```
// object: { "/css": "/assets/css" }
if (typeof aliases === "object" && !Array.isArray(aliases)) {
	const out = [];
	for (const [from, to] of Object.entries(aliases)) {
		if (!from || !to) continue;
		out.push([String(from), String(to)]);
	}
	// longest prefix first
	out.sort((a, b) => b[0].length - a[0].length);
	return out.length ? out : null;
}

// array: [ [from,to], ... ]
if (Array.isArray(aliases)) {
	const out = aliases
		.map((x) => Array.isArray(x) ? [String(x[0] || ""), String(x[1] || "")] : null)
		.filter(Boolean)
		.filter(([a, b]) => a && b);
	out.sort((a, b) => b[0].length - a[0].length);
	return out.length ? out : null;
}

return null;
```

}
function applyAliases(urlPath, aliases) {
if (!aliases) return urlPath;
for (const [from, to] of aliases) {
if (urlPath === from) return to;
if (urlPath.startsWith(from + "/")) return to + urlPath.slice(from.length);
}
return urlPath;
}

// ---------- caching/etag/range ----------
function weakEtag(size, mtimeMs) {
// fast + stable enough for static assets
return `W/"${String(size)}-${mtimeMs.toString(16)}"`;
}

function parseRange(rangeHeader, size) {
// only supports a single bytes range
// "bytes=0-99" or "bytes=100-" or "bytes=-100"
const s = String(rangeHeader || "").trim();
if (!s.startsWith("bytes=")) return null;
const spec = s.slice(6).split(",")[0].trim();
const dash = spec.indexOf("-");
if (dash < 0) return null;

```
let startStr = spec.slice(0, dash).trim();
let endStr = spec.slice(dash + 1).trim();

let start;
let end;

if (startStr === "") {
	// suffix
	const suffix = Number(endStr);
	if (!Number.isFinite(suffix) || suffix <= 0) return null;
	start = Math.max(0, size - suffix);
	end = size - 1;
} else {
	start = Number(startStr);
	if (!Number.isFinite(start) || start < 0) return null;

	if (endStr === "") {
		end = size - 1;
	} else {
		end = Number(endStr);
		if (!Number.isFinite(end) || end < start) return null;
		end = Math.min(end, size - 1);
	}
}

if (start >= size) return { unsat: true };
return { start, end };
```

}

function isLikelyCompressible(type) {
return (
type.startsWith("text/") ||
type === "application/json" ||
type.endsWith("+json") ||
type === "application/javascript" ||
type === "text/javascript" ||
type === "image/svg+xml" ||
type === "application/xml" ||
type.endsWith("+xml")
);
}

function pickPrecompressed(req, basePath, { brotli = true, gzip = true } = {}) {
const ae = String(getHeader(req, "accept-encoding") || "");
if (!ae) return null;

```
// prefer br > gzip
if (brotli && ae.includes("br")) return { path: `${basePath}.br`, encoding: "br" };
if (gzip && ae.includes("gzip")) return { path: `${basePath}.gz`, encoding: "gzip" };
return null;
```

}

export class StaticFileMiddleware {
constructor(publicPath, options = {}) {
this.publicRoot = path.resolve(publicPath || process.cwd());

```
	this.mount = normalizeMount(options.mount || "/");
	this.aliases = normalizeAliases(options.aliases);

	this.index = options.index || null;
	this.dotfiles = options.dotfiles || "ignore"; // "ignore" | "allow" | "deny"

	this.etag = options.etag !== false;
	this.range = options.range !== false;
	this.precompressed = options.precompressed || false;

	this.maxAgeSeconds = Number.isFinite(Number(options.maxAgeSeconds)) ? (Number(options.maxAgeSeconds) | 0) : 0;
	this.immutableFingerprints = options.immutableFingerprints !== false;
	this.cacheControl = options.cacheControl !== false;

	this.skipNoExt = options.skipNoExt !== false; // fast skip for non-file URLs
	this.fallthrough = options.fallthrough !== false;

	this.statCacheMax = options.statCacheMax || 8192;
	this.statCacheTtlMs = Number.isFinite(Number(options.statCacheTtlMs)) ? (Number(options.statCacheTtlMs) | 0) : 2000;

	this._statCache = new LRUMap(this.statCacheMax);
	this._inflight = new Map();

	this.memoryCacheEnabled = !!options.memoryCacheEnabled;
	this.memoryCacheMaxBytes = options.memoryCacheMaxBytes || 0;
	this.memoryCacheMaxFileSizeBytes = options.memoryCacheMaxFileSizeBytes || 0;
	this.memoryCacheMaxEntries = options.memoryCacheMaxEntries || 0;
	this._mem = new LRUBytes({
		maxBytes: this.memoryCacheMaxBytes,
		maxEntries: this.memoryCacheMaxEntries,
	});
}

_shouldHandle(urlPath) {
	if (this.mount !== "/") {
		return urlPath === this.mount || urlPath.startsWith(this.mount + "/");
	}
	return true;
}

_applyDotfilesPolicy(urlPath) {
	if (this.dotfiles === "allow") return true;

	// allow .well-known/*
	if (urlPath.startsWith("/.well-known/")) return true;

	// deny / ignore any segment starting with .
	const parts = urlPath.split("/");
	for (const seg of parts) {
		if (seg && seg[0] === ".") return false;
	}
	return true;
}

async _statCached(filePath) {
	const now = Date.now();
	const cached = this._statCache.get(filePath);
	if (cached && (now - cached.checkedAt) < this.statCacheTtlMs) return cached;

	if (this._inflight.has(filePath)) return this._inflight.get(filePath);

	const p = (async () => {
		const st = await fs.promises.stat(filePath);
		const rec = {
			filePath,
			size: st.size,
			mtimeMs: st.mtimeMs ?? st.mtime.getTime(),
			isFile: st.isFile(),
			checkedAt: now,
		};
		this._statCache.set(filePath, rec);
		return rec;
	})();

	this._inflight.set(filePath, p);
	try {
		return await p;
	} finally {
		this._inflight.delete(filePath);
	}
}

_setTypeHeaders(res, type) {
	// Use your rawnode-mime “headers.for” so charset + nosniff are correct.
	const hs = mime.headers?.for ? mime.headers.for(type) : { "Content-Type": mime.contentType(type) };
	for (const [k, v] of Object.entries(hs || {})) setHeader(res, k, v);
}

_setCachingHeaders(res, urlPath, type, st) {
	this._setTypeHeaders(res, type);

	if (this.etag) {
		setHeader(res, "ETag", weakEtag(st.size, st.mtimeMs));
	}
	setHeader(res, "Last-Modified", new Date(st.mtimeMs).toUTCString());

	if (!this.cacheControl) return;

	let maxAge = this.maxAgeSeconds;
	let immutable = false;

	if (this.immutableFingerprints && FINGERPRINT_RE.test(urlPath)) {
		maxAge = Math.max(maxAge, ONE_YEAR_SECONDS);
		immutable = true;
	}

	const parts = [`public`, `max-age=${Math.max(0, maxAge | 0)}`];
	if (immutable) parts.push("immutable");
	setHeader(res, "Cache-Control", parts.join(", "));
}

_isFresh(req, st) {
	const ims = getHeader(req, "if-modified-since");
	if (ims) {
		const t = Date.parse(String(ims));
		if (Number.isFinite(t) && st.mtimeMs <= t) return true;
	}

	if (this.etag) {
		const inm = String(getHeader(req, "if-none-match") || "");
		if (inm) {
			const et = weakEtag(st.size, st.mtimeMs);
			if (inm === et) return true;
		}
	}

	return false;
}

_makeMemKey(filePath, st, extra = "") {
	return `${filePath}|${st.size}|${st.mtimeMs}|${extra}`;
}

async handle(req, res, next) {
	try {
		const method = getMethod(req);
		if (method !== "GET" && method !== "HEAD") return next();

		let urlPath = sanitizeUrlPath(getPath(req));
		if (!urlPath || urlPath === "/") return next();

		// perf: skip non-file-looking URLs
		if (this.skipNoExt && !FILE_LIKE_RE.test(urlPath)) return next();

		// apply aliases FIRST (so /css/... => /assets/css/...)
		urlPath = applyAliases(urlPath, this.aliases);

		if (!this._shouldHandle(urlPath)) return next();
		if (!this._applyDotfilesPolicy(urlPath)) return this.dotfiles === "deny" ? (setStatus(res, 403), end(res)) : next();

		// directory index
		if (this.index && urlPath.endsWith("/")) {
			urlPath = urlPath + this.index;
		}

		// mount behavior: for this middleware design, mount means "strip from URL for fs lookup"
		// only when you set mount AND your publicRoot points to the mount directory.
		        // alias rewriting (e.g. "/css/app.css" -> "/assets/css/app.css")
    // IMPORTANT: must happen BEFORE mount filtering so legacy paths can rewrite INTO the mount.
       // alias rewriting FIRST (so "/css/*" can rewrite to "/assets/css/*" and then pass mount checks)
if (this._aliases && this._aliases.length) {
  urlPath = applyAliases(urlPath, this._aliases);
}

// mount filtering + strip mount prefix from filesystem resolution
if (this.mount !== "/") {
  if (urlPath === this.mount) urlPath = "/";
  else if (urlPath.startsWith(this.mount + "/")) urlPath = urlPath.slice(this.mount.length) || "/";
  else return next();
}


		const basePath = path.resolve(this.publicRoot, "." + urlPath);

		// traversal protection
		if (!isInside(this.publicRoot, basePath) && basePath !== this.publicRoot) return next();

		// content type based on ORIGINAL file (not .br/.gz)
		const type = mime.lookup(basePath) || "application/octet-stream";

		// precompressed selection
		let finalPath = basePath;
		let contentEncoding = null;

		if (this.precompressed && (isLikelyCompressible(type) || (mime.isCompressible && mime.isCompressible(type)))) {
			const pref = pickPrecompressed(
				req,
				basePath,
				typeof this.precompressed === "object" ? this.precompressed : undefined
			);
			if (pref) {
				try {
					await fs.promises.access(pref.path);
					finalPath = pref.path;
					contentEncoding = pref.encoding;
				} catch {
					// ignore
				}
			}
		}

		let st;
		try {
			st = await this._statCached(finalPath);
		} catch {
			return next();
		}
		if (!st.isFile) return next();

		// Conditional GET
		if (this._isFresh(req, st)) {
			this._setCachingHeaders(res, urlPath, type, st);
			if (contentEncoding) {
				setHeader(res, "Content-Encoding", contentEncoding);
				setHeader(res, "Vary", "Accept-Encoding");
			}
			setStatus(res, 304);
			return end(res);
		}

		// Range support
		const rangeHeader = this.range ? getHeader(req, "range") : null;
		let range = null;
		if (rangeHeader) {
			const parsed = parseRange(rangeHeader, st.size);
			if (parsed?.unsat) {
				this._setCachingHeaders(res, urlPath, type, st);
				setHeader(res, "Content-Range", `bytes */${st.size}`);
				setStatus(res, 416);
				return end(res);
			}
			if (parsed && parsed.start != null) range = parsed;
		}

		this._setCachingHeaders(res, urlPath, type, st);

		if (this.range) setHeader(res, "Accept-Ranges", "bytes");
		if (contentEncoding) {
			setHeader(res, "Content-Encoding", contentEncoding);
			setHeader(res, "Vary", "Accept-Encoding");
		}

		// HEAD
		if (method === "HEAD") {
			setStatus(res, range ? 206 : 200);
			if (range) {
				const len = range.end - range.start + 1;
				setHeader(res, "Content-Length", len);
				setHeader(res, "Content-Range", `bytes ${range.start}-${range.end}/${st.size}`);
			} else {
				setHeader(res, "Content-Length", st.size);
			}
			return end(res);
		}

		// Optional tiny-file memory cache (works great for icons/small JS/CSS)
		const canMem =
			this.memoryCacheEnabled &&
			this.memoryCacheMaxFileSizeBytes > 0 &&
			st.size <= this.memoryCacheMaxFileSizeBytes &&
			!range; // keep it simple (range streams)

		if (canMem) {
			const memKey = this._makeMemKey(finalPath, st, contentEncoding || "");
			const cached = this._mem.get(memKey);
			if (cached?.buf) {
				setStatus(res, 200);
				setHeader(res, "Content-Length", cached.buf.length);
				return end(getRawRes(res), cached.buf);
			}

			try {
				const buf = await fs.promises.readFile(finalPath);
				this._mem.set(memKey, buf, { type, urlPath, contentEncoding });
				setStatus(res, 200);
				setHeader(res, "Content-Length", buf.length);
				return end(getRawRes(res), buf);
			} catch {
				// fallback to streaming
			}
		}

		// Stream (with optional range)
		try {
			const rawRes = getRawRes(res);
			if (!rawRes) return next();

			if (range) {
				const len = range.end - range.start + 1;
				setStatus(res, 206);
				setHeader(res, "Content-Length", len);
				setHeader(res, "Content-Range", `bytes ${range.start}-${range.end}/${st.size}`);

				const rs = fs.createReadStream(finalPath, { start: range.start, end: range.end });
				rs.on("error", () => {
					try { setStatus(res, 500); end(res); } catch {}
				});
				await pipeline(rs, rawRes);
				return;
			}

			setStatus(res, 200);
			setHeader(res, "Content-Length", st.size);

			const rs = fs.createReadStream(finalPath);
			rs.on("error", () => {
				try { setStatus(res, 500); end(res); } catch {}
			});
			await pipeline(rs, rawRes);
			return;
		} catch {
			setStatus(res, 500);
			return end(res);
		}
	} catch (err) {
		if (this.fallthrough) return next(err);
		throw err;
	}
}
```

} 



Also here is our current kernel.js: 'use strict';

// src/http/Kernel.js

import { Request } from "./Request.js";
import { Response } from "./Response.js";
import { JsonParser } from "./middleware/JsonParser.js";
import { AuthMiddleware } from "./middleware/AuthMiddleware.js";
import { StaticFileMiddleware } from "./middleware/StaticFileMiddleware.js";
import path from "node:path";

const EMPTY_PARAMS = Object.freeze(Object.create(null));
const NOT_FOUND = Buffer.from('Not Found');
const INTERNAL_ERROR = Buffer.from('Internal Server Error');

const INTERNAL_ERROR_JSON = Buffer.from('{"error":"Internal Server Error"}');
const INTERNAL_ERROR_JSON_HEADERS = Object.freeze({
"Content-Type": "application/json; charset=utf-8",
"Content-Length": String(INTERNAL_ERROR_JSON.length),
});

const JSON_PARSER_OPTIONS = Object.freeze({
maxBytes: 1024 * 1024,        // 1MB
asyncThresholdBytes: 64 * 1024 // 64KB: offload JSON.parse only for big bodies
});

function normalizeMiddleware(mw) {
if (!mw) return null;

// Object middleware: { handle(req,res,next) }
if (mw.handle) {
return (req, res, next) => {
try {
const r = mw.handle(req, res, next);
if (r && typeof r.then === "function") r.catch(next);
} catch (e) {
next(e);
}
};
}

// Function middleware: (req,res,next)
if (typeof mw === "function") {
return (req, res, next) => {
try {
const r = mw(req, res, next);
if (r && typeof r.then === "function") r.catch(next);
} catch (e) {
next(e);
}
};
}

return null;
}

export class Kernel {
/**

* @param {Application} app
* @param {Router} router
  */
  constructor(app, router) {
  this.app = app;
  this.router = router;

```
// Global middleware (keep this list *minimal* for max RPS)
```

```
   // Global middleware (keep this list *minimal* for max RPS)
const jsonParser = new JsonParser(JSON_PARSER_OPTIONS);


    this.middleware = [
  jsonParser,

        // Static assets (mount + aliases share the same source of truth)
  (() => {
    const config = this.app.resolve("config");
    const appCfg = config.get("app") || {};
    const assetsCfg = config.get("assets") || appCfg.assets || {};

    const normalizeMount = (m) => {
      let s = String(m ?? "/assets").trim();
      if (!s.startsWith("/")) s = "/" + s;
      s = s.replace(/\/+$/, "");
      return s === "" ? "/" : s;
    };

    const assetsMount = normalizeMount(assetsCfg.mount ?? assetsCfg.path ?? "/assets");

    // Disk location:
    // default = "<public>/<mountDir>" (e.g. public/assets when mount is /assets)
    // override with assetsCfg.diskSubdir if you want URL mount != disk folder.
    const diskSubdirRaw =
      assetsCfg.diskSubdir ?? assetsCfg.publicSubdir ?? assetsCfg.dir ?? assetsMount.replace(/^\//, "");
    const diskSubdir = String(diskSubdirRaw || "").replace(/^\/+|\/+$/g, "");

    const publicRoot =
      assetsCfg.publicRoot ??
      assetsCfg.publicPath ??
      appCfg.publicPath ??
      path.join(process.cwd(), "public");

    const assetsPublicPath = diskSubdir ? path.join(publicRoot, diskSubdir) : publicRoot;

    const joinMount = (base, rel) => {
      const r = String(rel || "").replace(/^\/+/, "");
      const b = String(base || "/").replace(/\/+$/, "");
      if (!b || b === "/") return "/" + r;
      return b + "/" + r;
    };

    // Default legacy aliases (templates can keep /css, /js, /img...)
    const defaultAliases = {
      "/css": joinMount(assetsMount, "css"),
      "/js": joinMount(assetsMount, "js"),
      "/img": joinMount(assetsMount, "img"),
      "/fonts": joinMount(assetsMount, "fonts"),
      "/less": joinMount(assetsMount, "less"),
      "/swf": joinMount(assetsMount, "swf"),
    };

    const aliases =
      assetsCfg.aliases && typeof assetsCfg.aliases === "object" && !Array.isArray(assetsCfg.aliases)
        ? assetsCfg.aliases
        : defaultAliases;

    const staticCfg = assetsCfg.static || {};

    return new StaticFileMiddleware(assetsPublicPath, {
      // ✅ tie mount + aliases together
      mount: assetsMount,
      aliases,

      // caching
      maxAgeSeconds: Number.isFinite(Number(staticCfg.maxAgeSeconds)) ? Number(staticCfg.maxAgeSeconds) : 0,
      immutableFingerprints: staticCfg.immutableFingerprints !== false,
      etag: staticCfg.etag !== false,
      cacheControl: staticCfg.cacheControl !== false,

      // perf
      precompressed: staticCfg.precompressed ?? true,
      statCacheMax: Number.isFinite(Number(staticCfg.statCacheMax)) ? Number(staticCfg.statCacheMax) : 8192,
      statCacheTtlMs: Number.isFinite(Number(staticCfg.statCacheTtlMs)) ? Number(staticCfg.statCacheTtlMs) : 2000,

      // microcache (enabled when > 0)
      memoryCacheMaxBytes: Number.isFinite(Number(staticCfg.memoryCacheMaxBytes))
        ? Number(staticCfg.memoryCacheMaxBytes)
        : 16 * 1024 * 1024,
      memoryCacheMaxEntries: Number.isFinite(Number(staticCfg.memoryCacheMaxEntries))
        ? Number(staticCfg.memoryCacheMaxEntries)
        : 2048,
      memoryCacheMaxFileSizeBytes: Number.isFinite(Number(staticCfg.memoryCacheMaxFileSizeBytes))
        ? Number(staticCfg.memoryCacheMaxFileSizeBytes)
        : 256 * 1024,

      // behavior
      dotfiles: staticCfg.dotfiles || "ignore",
      index: staticCfg.index || null,
      skipNoExt: staticCfg.skipNoExt !== false,
      fallthrough: staticCfg.fallthrough !== false,

      // range
      range: staticCfg.range !== false,
    });
  })(),



];


// Route middleware aliases
    // Route middleware aliases
// Ultra mode bypasses globals, so allow enabling key middleware per-route.
this.routeMiddleware = {
  auth: new AuthMiddleware(),

  // Per-route JSON parsing (useful when globals are bypassed)
  //json: new JsonParser(),
        // Per-route JSON parsing (useful when globals are bypassed)
  json: jsonParser,


  // Per-route session enablement (skips if session already exists)
  session: (req, res, next) => {
    if (req.session !== undefined) return next();

    // Lazy session middleware discovery (only check until found)
    if (!this._sessionChecked) {
      this._sessionChecked = true;
      if (this.app.container?.has?.("session.middleware")) {
        const mw = this.app.resolve("session.middleware");
        this._sessionFn = normalizeMiddleware(mw);
      }
    } else if (!this._sessionFn && this.app.container?.has?.("session.middleware")) {
      const mw = this.app.resolve("session.middleware");
      this._sessionFn = normalizeMiddleware(mw);
    }

    const fn = this._sessionFn;
    if (!fn) return next();
    return fn(req, res, next);
  },
};

// this.routeMiddleware = {
//   auth: new AuthMiddleware(),
// };

if (this.router.setMiddlewareMap) {
  this.router.setMiddlewareMap(this.routeMiddleware);
}

// Pre-normalize global middleware so we don't branch per request
this._global = [];
for (let i = 0; i < this.middleware.length; i++) {
  const fn = normalizeMiddleware(this.middleware[i]);
  if (fn) this._global.push(fn);
}

// Session middleware (lazy discovery once it exists)
this._sessionFn = null;
this._sessionChecked = false;


this._onError = (err, req, res) => {
```

try {
if (!res || res.headersSent) return;
res.writeHead(500, INTERNAL_ERROR_JSON_HEADERS);
res.end(INTERNAL_ERROR_JSON);
} catch (_) {}
};

}

use(middleware) {
this.middleware.push(middleware);
const fn = normalizeMiddleware(middleware);
if (fn) this._global.push(fn);
}

/**

* Fast, non-async entrypoint: avoids per-request Promise creation.
  */
  handle(rawReq, rawRes) {
  const request = Request.capture(rawReq);
  //const response = new Response(rawRes, this.app, request);
  const response = Response.capture(rawRes, this.app, request);

```
request.app = this.app;
```

```
// Lazy session middleware discovery (only check until found)
if (!this._sessionChecked) {
  this._sessionChecked = true;
  if (this.app.container?.has?.("session.middleware")) {
    const mw = this.app.resolve("session.middleware");
    this._sessionFn = normalizeMiddleware(mw);
  }
} else if (!this._sessionFn && this.app.container?.has?.("session.middleware")) {
  // If session provider registers after first request in some setups:
  const mw = this.app.resolve("session.middleware");
  this._sessionFn = normalizeMiddleware(mw);
}

let idx = 0;
const stack = this._global;
const sessionFn = this._sessionFn;

const onError = this._onError;



const next = (err) => {
  // if (err) return onError(err);
  if (err) return onError(err, request, response);

  if (idx < stack.length) {
    const fn = stack[idx++];
    fn(request, response, next);
    return;
  }

  if (sessionFn) {
    // Run session as the final global layer (if present)
    sessionFn(request, response, (sessErr) => {
      if (sessErr) return onError(sessErr, request, response);
      this.router.dispatch(request, response, onError);
    });
    return;
  }

  // Dispatch to Router (fast, no Promise)
  this.router.dispatch(request, response, onError);
};

    next();
```

}

/**

* Ultra entrypoint:
* * Skips ALL global middleware (body parser, static, etc)
* * Skips session middleware (unless enabled per-route via `.middleware('session')`)
* * Supports a true "raw" benchmark path for routes marked via `.raw()` / `.ultra()`
    */
    handleUltra(rawReq, rawRes) {
    const app = this.app;

```
// 1) Match route (allocation-free match object)
```

```
const match = this.router.match(rawReq.method, rawReq.url);
if (!match || !match.handler) {
  rawRes.statusCode = 404;
  rawRes.end(NOT_FOUND);
  return;
}

const route = match.handler;
const params = match.params || EMPTY_PARAMS;

// 2) Ultra-hot-path: raw route + no middleware => no wrappers
    // 2) Ultra v2: precompiled raw dispatch (single property read + call)
const ultra = route._ultra;
if (ultra) {
  ultra(rawReq, rawRes, app, params);
  return;
}


// 3) Wrapped path (still no global middleware)
const request = Request.capture(rawReq);
//const response = new Response(rawRes, app, request);
    const response = Response.capture(rawRes, app, request);

request.app = app;
request.params = params;


    const onError = this._onError;



this.router.runRoute(route, request, response, onError);
```

}
}

//     next();
//   }
// }


Here is our current  ViewServiceProvider: 


'use strict';

// src/foundation/providers/ViewServiceProvider.js

import path from "node:path";
import { readFile, stat } from "node:fs/promises";
import { RawView } from "#view"; // Adjust based on your view exports

export class ViewServiceProvider {
    static dependencies = ["app"];
    static priority = 5;

    constructor(app) {
        this.app = app;
    }

    register() {
        const config = this.app.resolve("config");

        // Resolve paths
        const viewPath = this.app.rootPath + "/resources/views";

        // Bind View Engine
        this.app.singleton("view", () => {
            const appCfg = config.get("app") || {};
            const assetsCfg = config.get("assets") || appCfg.assets || {};

            const isProd = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";

            const baseUrlRaw = assetsCfg.baseUrl ?? assetsCfg.url ?? appCfg.assetUrl ?? process.env.ASSET_URL ?? "";
            const mountRaw = assetsCfg.mount ?? assetsCfg.path ?? "/assets";
            const version = assetsCfg.version ?? process.env.ASSET_VERSION ?? "";

            const baseUrl = String(baseUrlRaw || "").replace(/\/+$/, "");
            let mount = String(mountRaw || "/assets");
            if (!mount.startsWith("/")) mount = "/" + mount;
            mount = mount.replace(/\/+$/, "");
            if (mount === "") mount = "/";

            const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

            /**
             * asset(path, { version: false | string })
             * - default: appends ?v=ASSET_VERSION when configured
             * - version:false: disables query versioning (useful for Mix/Vite hashed outputs)
             */
            const asset = (p, opts = {}) => {
                if (p == null) return baseUrl ? baseUrl + mount : mount;

                let s = String(p).trim();
                if (!s) return baseUrl ? baseUrl + mount : mount;

                // passthrough for absolute URLs / special schemes
                const lower = s.toLowerCase();
                if (
                    lower.startsWith("http://") ||
                    lower.startsWith("https://") ||
                    lower.startsWith("//") ||
                    lower.startsWith("data:") ||
                    lower.startsWith("blob:")
                ) {
                    return s;
                }

                // normalize "./"
                while (s.startsWith("./")) s = s.slice(2);

                // ensure leading slash
                if (!s.startsWith("/")) s = "/" + s;

                // apply mount unless already mounted
                if (mount !== "/" && !(s === mount || s.startsWith(mount + "/"))) {
                    s = mount + s;
                }

                // versioning (optional)
                let chosenVersion = version;
                if (opts && typeof opts === "object" && hasOwn(opts, "version")) {
                    chosenVersion = opts.version;
                }

                if (chosenVersion && chosenVersion !== false) {
                    const sep = s.includes("?") ? "&" : "?";
                    s = s + sep + "v=" + encodeURIComponent(String(chosenVersion));
                }

                return baseUrl ? baseUrl + s : s;
            };

            const view = new RawView({
                root: viewPath,
                cache: isProd,
            });

            // Global helpers
            view.helper("asset", asset);

            // Blade-ish directive: @asset('css/style.css')
            view.directive("asset", (args) => {
                const a = String(args || "").trim();
                if (!a) return `_out += asset();`;
                return `_out += asset(${a});`;
            });

            // ------------------------------------------------------------
            // Mix/Vite manifest helpers (zero deps, async + cached)
            // ------------------------------------------------------------

            const publicRoot =
                assetsCfg.publicRoot ??
                assetsCfg.publicPath ??
                appCfg.publicPath ??
                path.join(this.app.rootPath, "public");

            const mountDir = mount === "/" ? "" : mount.replace(/^\//, "");

            const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

            const escapeAttr = (v) =>
                String(v)
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#39;");

            const createJsonStore = (absPath, { ttlMs = 0 } = {}) => {
                let cache = null;
                let meta = null; // { mtimeMs, size }
                let inflight = null;
                let nextCheck = 0;

                const read = async () => {
                    // ttlMs === 0 => load once (prod default)
                    if (cache && ttlMs === 0) return cache;

                    const now = Date.now();
                    if (cache && ttlMs > 0 && now < nextCheck) return cache;
                    if (ttlMs > 0) nextCheck = now + ttlMs;

                    if (inflight) return inflight;

                    inflight = (async () => {
                        try {
                            const st = await stat(absPath);

                            // If unchanged, reuse in-memory object
                            if (cache && meta && meta.mtimeMs === st.mtimeMs && meta.size === st.size) {
                                return cache;
                            }

                            const raw = await readFile(absPath, "utf8");
                            const parsed = JSON.parse(raw);

                            cache = parsed && typeof parsed === "object" ? parsed : {};
                            meta = { mtimeMs: st.mtimeMs, size: st.size };
                            return cache;
                        } catch (err) {
                            // Dev-friendly: manifest may not exist yet or may be mid-write.
                            if (!cache) cache = {};
                            return cache;
                        } finally {
                            inflight = null;
                        }
                    })();

                    return inflight;
                };

                return { path: absPath, read };
            };

            const resolvePublicPath = (relOrAbs) => {
                if (!relOrAbs) return null;
                const s = String(relOrAbs);
                if (path.isAbsolute(s)) return s;

                // allow "build/manifest.json" style paths
                const parts = s.split(/[\\/]+/).filter(Boolean);
                return path.join(publicRoot, mountDir, ...parts);
            };

            const manifestTtlMs = (() => {
                const cfg = assetsCfg.manifestTtlMs ?? assetsCfg.manifestTtl ?? assetsCfg.manifestCacheTtlMs;
                if (cfg == null) return isProd ? 0 : 500; // dev: refresh quickly, prod: load once
                const n = Number(cfg);
                return Number.isFinite(n) && n >= 0 ? Math.floor(n) : isProd ? 0 : 500;
            })();

            // ----------------------------
            // mix() helper (mix-manifest.json)
            // ----------------------------
            const mixCfg = assetsCfg.mix || {};
            const mixManifestPath = resolvePublicPath(mixCfg.manifestPath ?? mixCfg.manifest ?? "mix-manifest.json");
            const mixStore = mixManifestPath ? createJsonStore(mixManifestPath, { ttlMs: manifestTtlMs }) : null;

            const normalizeMixKey = (p) => {
                let s = String(p ?? "").trim();
                while (s.startsWith("./")) s = s.slice(2);
                if (!s.startsWith("/")) s = "/" + s;
                return s;
            };

            const mix = async (p, options = {}) => {
                const strict = options?.strict ?? mixCfg.strict ?? isProd;

                if (!mixStore) return asset(p);

                const key = normalizeMixKey(p);
                const manifest = await mixStore.read();

                const mapped = manifest?.[key] ?? manifest?.[key.replace(/^\//, "")];
                if (!mapped) {
                    if (strict) {
                        throw new Error(`[mix] Missing manifest entry for "${key}" in ${mixStore.path}`);
                    }
                    return asset(p);
                }

                // ✅ hashed output is already versioned → do NOT append ?v=ASSET_VERSION
                return asset(mapped, { version: false });
            };

            view.helper("mix", mix);

            // ----------------------------
            // vite() helper (@vite-style manifest.json)
            // ----------------------------
            const viteCfg = assetsCfg.vite || {};
            const viteBuildDirRaw = viteCfg.buildDir ?? assetsCfg.buildDir ?? "build";
            const viteBuildDir = String(viteBuildDirRaw || "build")
                .replace(/^\/+/, "")
                .replace(/\/+$/, "");

            // Dev server URL (recommended for dev):
            //   VITE_DEV_SERVER_URL=http://localhost:5173
            const viteDevServer =
                viteCfg.devServer ??
                process.env.VITE_DEV_SERVER_URL ??
                process.env.VITE_DEV_SERVER ??
                process.env.VITE_URL ??
                "";

            const viteManifestRel = viteCfg.manifestPath ?? viteCfg.manifest ?? "manifest.json";
            const viteManifestPath = (() => {
                if (!viteManifestRel) return null;
                const rel = String(viteManifestRel);
                if (path.isAbsolute(rel)) return rel;

                // If user supplied "build/manifest.json", don't double-prepend buildDir.
                const hasSep = /[\\/]/.test(rel);
                const finalRel = hasSep ? rel : `${viteBuildDir}/${rel}`;
                return resolvePublicPath(finalRel);
            })();

            const viteStore = viteManifestPath ? createJsonStore(viteManifestPath, { ttlMs: manifestTtlMs }) : null;

            let viteManifestRef = null;
            let viteSrcIndex = null; // Map<src, key>

            const normalizeViteKey = (k) =>
                String(k ?? "")
                    .trim()
                    .replace(/^[\\/]+/, "");

            const buildViteAsset = (relFile) => {
                let s = String(relFile ?? "").replace(/^[\\/]+/, "");
                if (viteBuildDir && !s.startsWith(viteBuildDir + "/")) {
                    s = viteBuildDir + "/" + s;
                }
                // ✅ vite build files are hashed → no ASSET_VERSION
                return asset(s, { version: false });
            };

            const ensureViteIndex = (manifest) => {
                if (manifest === viteManifestRef) return;

                viteManifestRef = manifest;
                viteSrcIndex = new Map();

                for (const [k, v] of Object.entries(manifest || {})) {
                    if (v && typeof v === "object" && typeof v.src === "string") {
                        viteSrcIndex.set(normalizeViteKey(v.src), k);
                    }
                }
            };

            const resolveViteEntry = (manifest, entry) => {
                const n = normalizeViteKey(entry);
                const key = manifest?.[n] ? n : viteSrcIndex?.get(n);
                return key ? { key, rec: manifest[key] } : null;
            };

            const collectViteDeps = (manifest, key, seen, acc) => {
                const rec = manifest?.[key];
                if (!rec || typeof rec !== "object") return;

                const imports = Array.isArray(rec.imports) ? rec.imports : [];
                for (const impKey of imports) {
                    if (seen.has(impKey)) continue;
                    seen.add(impKey);
                    acc.push(impKey);
                    collectViteDeps(manifest, impKey, seen, acc);
                }
            };

            const vite = async (...args) => {
                // Supported signatures:
                //  - vite(entry | entries)
                //  - vite(entry | entries, options)
                //  - vite(entry | entries, options, $sys)
                //  - vite(entry | entries, $sys)
                let sys = null;
                if (args.length && args[args.length - 1] && typeof args[args.length - 1].include === "function") {
                    sys = args.pop();
                }

                const entrypoints = args[0];
                const options = isPlainObject(args[1]) ? args[1] : {};

                const entries = Array.isArray(entrypoints) ? entrypoints : entrypoints != null ? [entrypoints] : [];

                if (!entries.length) return "";

                // Per-render dedupe (works best when passed $sys via @vite directive)
                const state =
                    sys &&
                    (sys.__vite ??= {
                        clientInjected: false,
                        modulePreloads: new Set(),
                        css: new Set(),
                        scripts: new Set(),
                    });

                const tags = [];

                // DEV MODE (Vite dev server)
                if (!isProd && viteDevServer) {
                    const devBase = String(viteDevServer).replace(/\/+$/, "");
                    const devUrl = (p) => devBase + "/" + String(p).replace(/^[\\/]+/, "");

                    const withClient = options.withClient ?? true;
                    if (withClient && (!state || !state.clientInjected)) {
                        tags.push(`<script type="module" src="${escapeAttr(devUrl("@vite/client"))}"></script>`);
                        if (state) state.clientInjected = true;
                    }

                    for (const e of entries) {
                        const key = normalizeViteKey(e);
                        if (!key) continue;

                        // Dedup identical tags within same render
                        if (state && state.scripts.has(key)) continue;

                        if (key.endsWith(".css")) {
                            tags.push(`<link rel="stylesheet" href="${escapeAttr(devUrl(key))}">`);
                        } else {
                            tags.push(`<script type="module" src="${escapeAttr(devUrl(key))}"></script>`);
                        }

                        if (state) state.scripts.add(key);
                    }

                    return tags.join("\n");
                }

                // PROD MODE (manifest.json)
                if (!viteStore) {
                    // No manifest configured; best-effort fall back to direct asset() usage.
                    for (const e of entries) {
                        const key = String(e ?? "").trim();
                        if (!key) continue;

                        if (key.endsWith(".css")) {
                            tags.push(`<link rel="stylesheet" href="${escapeAttr(asset(key))}">`);
                        } else {
                            tags.push(`<script type="module" src="${escapeAttr(asset(key))}"></script>`);
                        }
                    }
                    return tags.join("\n");
                }

                const manifest = await viteStore.read();
                ensureViteIndex(manifest);

                const preload = options.preload ?? true;
                const crossorigin = options.crossorigin ?? viteCfg.crossorigin ?? "anonymous";
                const nonce = options.nonce ?? null;
                const strict = options.strict ?? viteCfg.strict ?? isProd;

                const pushAttrs = (extra = {}) => {
                    const attrs = [];
                    if (crossorigin) attrs.push(`crossorigin="${escapeAttr(crossorigin)}"`);
                    if (nonce) attrs.push(`nonce="${escapeAttr(nonce)}"`);
                    for (const [k, v] of Object.entries(extra)) {
                        if (v == null || v === false) continue;
                        if (v === true) attrs.push(`${k}`);
                        else attrs.push(`${k}="${escapeAttr(v)}"`);
                    }
                    return attrs.length ? " " + attrs.join(" ") : "";
                };

                // Resolve entries + collect deps
                const entryObjs = [];
                for (const e of entries) {
                    const resolved = resolveViteEntry(manifest, e);
                    if (!resolved?.rec) {
                        if (strict) {
                            throw new Error(`[vite] Missing manifest entry for "${e}" in ${viteStore.path}`);
                        }
                        continue;
                    }
                    entryObjs.push(resolved);
                }

                const depKeys = [];
                const seen = new Set();
                for (const { key } of entryObjs) {
                    if (seen.has(key)) continue;
                    seen.add(key);
                    collectViteDeps(manifest, key, seen, depKeys);
                }

                // Preload imported chunks
                if (preload) {
                    for (const depKey of depKeys) {
                        const rec = manifest?.[depKey];
                        if (!rec?.file) continue;

                        const href = buildViteAsset(rec.file);
                        if (state && state.modulePreloads.has(href)) continue;

                        const integrity = rec.integrity ?? null;
                        tags.push(
                            `<link rel="modulepreload" href="${escapeAttr(href)}"${pushAttrs(
                                integrity ? { integrity } : {}
                            )}>`
                        );

                        if (state) state.modulePreloads.add(href);
                    }
                }

                // CSS (from entries + deps)
                const cssFiles = new Set();
                const addCssFromRec = (rec) => {
                    const css = Array.isArray(rec?.css) ? rec.css : [];
                    for (const c of css) cssFiles.add(c);
                };

                for (const { rec } of entryObjs) addCssFromRec(rec);
                for (const depKey of depKeys) addCssFromRec(manifest?.[depKey]);

                for (const cssRel of cssFiles) {
                    const href = buildViteAsset(cssRel);
                    if (state && state.css.has(href)) continue;

                    tags.push(`<link rel="stylesheet" href="${escapeAttr(href)}"${pushAttrs()}>`);
                    if (state) state.css.add(href);
                }

                // Entry scripts
                for (const { rec } of entryObjs) {
                    if (!rec?.file) continue;

                    const src = buildViteAsset(rec.file);
                    if (state && state.scripts.has(src)) continue;

                    const integrity = rec.integrity ?? null;
                    tags.push(
                        `<script type="module" src="${escapeAttr(src)}"${pushAttrs(
                            integrity ? { integrity } : {}
                        )}></script>`
                    );
                    if (state) state.scripts.add(src);
                }

                return tags.join("\n");
            };

            view.helper("vite", vite);

            // Blade-ish directives:
            //   @vite('resources/js/app.js')
            //   @vite(['resources/css/app.css', 'resources/js/app.js'])
            //   @mix('css/app.css')
            view.directive("vite", (args) => {
                const a = String(args || "").trim();
                if (!a) return `_out += await vite([], $sys);`;
                return `_out += await vite(${a}, $sys);`;
            });

            view.directive("mix", (args) => {
                const a = String(args || "").trim();
                if (!a) return "";
                return `_out += await mix(${a});`;
            });

            return view;
        });
    }
}
