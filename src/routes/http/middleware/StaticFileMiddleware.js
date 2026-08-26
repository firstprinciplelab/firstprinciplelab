//src/http/middleware/StaticFileMiddleware.js
"use strict";

import fs from "node:fs";
import path from "node:path";
import { pipelineToResponse } from "../support/ResponseListenerBudget.js";
import mime from "#mime";

/**
 * StaticFileMiddleware (RawNode)
 * - Fully async / non-blocking (streaming + pipeline backpressure)
 * - Safe path resolution (no traversal)
 * - Aliases (e.g. /css/* -> /assets/css/*)
 * - ETag + If-None-Match, If-Modified-Since
 * - Range requests (single range)
 * - Precompressed sidecars (.br/.gz)
 * - LRU stat cache + inflight dedupe
 * - Optional in-memory microcache for tiny hot assets
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const FILE_LIKE_RE = /\/[^/]+\.[a-z0-9]{1,10}$/i;
const FINGERPRINT_RE = /(?:\.[a-f0-9]{8,}|-[a-f0-9]{8,})\./i;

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
	return (m.startsWith("/") ? m : `/${m}`).replace(/\/+$/, "");
}
function sanitizeUrlPath(urlPath) {
	let p = String(urlPath || "");
	// remove query/hash if any
	const q = p.indexOf("?");
	if (q >= 0) p = p.slice(0, q);
	const h = p.indexOf("#");
	if (h >= 0) p = p.slice(0, h);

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
}
function isInside(root, target) {
	const rel = path.relative(root, target);
	return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function normalizeAliases(aliases) {
	if (!aliases) return null;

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

	// prefer br > gzip
	if (brotli && ae.includes("br")) return { path: `${basePath}.br`, encoding: "br" };
	if (gzip && ae.includes("gzip")) return { path: `${basePath}.gz`, encoding: "gzip" };
	return null;
}

export class StaticFileMiddleware {
	constructor(publicPath, options = {}) {
		this.publicRoot = path.resolve(publicPath || process.cwd());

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
					await pipelineToResponse(rs, res);
					return;
				}

				setStatus(res, 200);
				setHeader(res, "Content-Length", st.size);

				const rs = fs.createReadStream(finalPath);
				rs.on("error", () => {
					try { setStatus(res, 500); end(res); } catch {}
				});
				await pipelineToResponse(rs, res);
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
}


