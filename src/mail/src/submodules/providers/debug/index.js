"use strict";

// src/core/modules/mail/providers/debug/index.js

/**
 * DebugProvider — high‑fidelity dev/test adapter (zero‑dep, CommonJS).
 * Captures normalized messages, builds optional EML via base `_buildMime`,
 * stores to fast in‑memory ring buffers (per inbox), supports search/export,
 * chaos simulation (delay/fail), redaction, tiny viewer, fixtures/replay,
 * and lightweight metrics — without blocking the event loop.
 *
 * Base contract & utilities referenced from Provider (normalize/mime/rate/retry/hooks). :contentReference[oaicite:0]{index=0}
 * SMTP provider reference for capability symmetry (mirror target). :contentReference[oaicite:1]{index=1}
 */

// Node core only
const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { PassThrough, Transform, Readable } = require("stream");
const { setTimeout: sleep } = require("timers/promises");

const Provider = require("../../provider");


function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

// ------------------------------ helpers (local, zero‑dep) ------------------------------
async function _ensureDir(dir) {
    try {
        await fsp.mkdir(dir, { recursive: true });
    } catch {}
}
async function _fileExists(file) {
    try {
        await fsp.access(file, fs.constants.R_OK);
        return true;
    } catch {
        return false;
    }
}
function _fileStreamOrEmpty(file) {
    if (!file) return Readable.from(Buffer.alloc(0));
    const out = new PassThrough();
    const rs = fs.createReadStream(file);
    rs.on("error", () => out.end());
    rs.pipe(out);
    return out;
}
function _parseRotate(str) {
    if (typeof str === "number") return Math.max(0, str | 0);
    const s = String(str || "")
        .trim()
        .toUpperCase();
    const m = s.match(/^(\d+)\s*(B|KB|MB|GB)?$/);
    if (!m) return 50 * 1024 * 1024;
    const v = Number(m[1] || 0);
    const u = m[2] || "B";
    const f = u === "KB" ? 1024 : u === "MB" ? 1024 * 1024 : u === "GB" ? 1024 * 1024 * 1024 : 1;
    return v * f;
}
function _safeJSONStringify(o) {
    try {
        return JSON.stringify(o);
    } catch {
        return "{}";
    }
}
async function _writeAtomic(dest, bufOrStream) {
    const dir = path.dirname(dest);
    await _ensureDir(dir);
    const tmp = path.join(dir, "." + path.basename(dest) + "." + process.pid + "." + crypto.randomBytes(4).toString("hex") + ".tmp");
    await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(tmp, { mode: 0o600 });
        ws.on("error", reject);
        ws.on("finish", resolve);
        if (Buffer.isBuffer(bufOrStream)) {
            ws.end(bufOrStream);
        } else {
            bufOrStream.on("error", reject).pipe(ws);
        }
    });
    await new Promise((resolve, reject) => fs.rename(tmp, dest, (e) => (e ? reject(e) : resolve())));
}
async function _appendJSONL(file, line) {
    await _ensureDir(path.dirname(file));
    await new Promise((resolve, reject) => fs.appendFile(file, line + "\n", (e) => (e ? reject(e) : resolve())));
}
async function _streamToBuffer(stream, cap) {
    const chunks = [];
    let size = 0;
    return await new Promise((resolve, reject) => {
        stream.on("data", (c) => {
            size += c.length;
            if (cap && size > cap) {
                stream.destroy(Object.assign(new Error("OversizeError: cap exceeded"), { code: "EMAX" }));
                return;
            }
            chunks.push(c);
        });
        stream.on("error", reject);
        stream.on("end", () => resolve(Buffer.concat(chunks)));
    });
}
function _rngMulberry32(seed) {
    let t = seed >>> 0;
    return function () {
        t += 0x6d2b79f5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
}
function _maskValue(v) {
    const s = String(v == null ? "" : v);
    if (s.length <= 4) return "***";
    return s.slice(0, 2) + "***" + s.slice(-2);
}
function _applyHeaderRedaction(headers, patterns) {
    if (!headers || typeof headers !== "object") return {};
    const out = {};
    const pats = Array.isArray(patterns) ? patterns : [];
    const keys = Object.keys(headers);
    for (const k of keys) {
        const hit = pats.some((re) => re && typeof re.test === "function" && re.test(k));
        out[k] = hit ? _maskValue(headers[k]) : headers[k];
    }
    return out;
}
function _applyPathRedaction(obj, paths) {
    if (!obj || typeof obj !== "object") return {};
    const c = JSON.parse(JSON.stringify(obj));
    const list = Array.isArray(paths) ? paths : [];
    for (const p of list) {
        const segs = String(p || "")
            .split(".")
            .filter(Boolean);
        let ref = c;
        for (let i = 0; i < segs.length - 1; i++) {
            if (ref && typeof ref === "object" && segs[i] in ref) {
                ref = ref[segs[i]];
            } else {
                ref = null;
                break;
            }
        }
        if (ref && typeof ref === "object") {
            const leaf = segs[segs.length - 1];
            if (leaf in ref) ref[leaf] = _maskValue(ref[leaf]);
        }
    }
    return c;
}
class _TeeCapture extends Transform {
    constructor(opts) {
        super();
        this._bytes = 0;
        this._sha = crypto.createHash("sha256");
        this._threshold = (opts && opts.threshold) | 0 || 1024 * 1024;
        this._path = null;
        this._ws = null;
        this._done = false;
    }
    _maybeStartFile() {
        if (this._ws || this._bytes < this._threshold) return;
        const file = path.join(os.tmpdir(), `rnmail-att-${process.pid}-${Date.now()}-${crypto.randomBytes(5).toString("hex")}.bin`);
        this._path = file;
        this._ws = fs.createWriteStream(file, { mode: 0o600 });
        this._ws.on("error", (e) => this.destroy(e));
    }
    _transform(chunk, enc, cb) {
        try {
            const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            this._bytes += b.length;
            this._sha.update(b);
            this._maybeStartFile();
            if (this._ws) this._ws.write(b);
            this.push(b);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _final(cb) {
        try {
            if (this._ws) this._ws.end();
            this._done = true;
            cb();
        } catch (e) {
            cb(e);
        }
    }
    meta() {
        return {
            bytes: this._bytes | 0,
            sha256: this._sha.digest("hex"),
            path: this._path,
        };
    }
}

// ------------------------------ DebugProvider ------------------------------
class DebugProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "debug" }, opts));
        this._boxes = new Map(); // name -> { ring, head, tail, count, max, idx, cfg }
        this._currentBox = "default";
        this._seed = (opts && opts.seed) | 0 || 0xc0ffee;
        this._rng = _rngMulberry32(this._seed);
        this._viewer = { server: null, host: "127.0.0.1", port: 0, enabled: false };
        this._defaults = {
            tags: {},
            redact: { headers: [/authorization/i, /x-api-key/i], bodyPaths: [] },
            limit: { maxInMemory: 500, maxBytesPerMsg: (this._security && this._security.maxBytes) | 0 || 25 * 1024 * 1024 },
            delay: { minMs: 0, maxMs: 0, jitter: true },
            fail: { rate: 0, codes: [] }, // codes: ['ECONNRESET','TRANSIENT','PERMANENT']
            persist: { dir: null, mode: "auto", rotateAfter: "50MB" },
            attThreshold: 1024 * 1024, // 1MB
        };
        this._recording = null; // { box, items:[] }
        // prime default box
        this.box(this._currentBox);
    }

    // ---- DX chainers -------------------------------------------------------
    box(name) {
        const nm = String(name || "default");
        if (this._boxes.has(nm) === false) {
            this._boxes.set(nm, this._makeInbox(nm));
        }
        this._currentBox = nm;
        return this;
    }
    tags(obj) {
        const b = this._boxes.get(this._currentBox);
        Object.assign(b.cfg.tags, obj || {});
        return this;
    }
    redact(policy) {
        const b = this._boxes.get(this._currentBox);
        if (policy && policy.headers) b.cfg.redact.headers = policy.headers.slice(0);
        if (policy && policy.bodyPaths) b.cfg.redact.bodyPaths = policy.bodyPaths.slice(0);
        return this;
    }
    limit(cfg) {
        const b = this._boxes.get(this._currentBox);
        if (cfg && typeof cfg.maxInMemory === "number") {
            b.max = Math.max(1, cfg.maxInMemory | 0);
            // resize ring if needed
            if (b.ring.length !== b.max) {
                const newRing = new Array(b.max);
                let i = 0;
                for (const msg of this._iterInbox(b)) {
                    if (i >= b.max) break;
                    newRing[i++] = msg;
                }
                b.ring = newRing;
                b.head = 0;
                b.tail = i % b.max;
                b.count = Math.min(i, b.max);
            }
        }
        if (cfg && typeof cfg.maxBytesPerMsg === "number") b.cfg.limit.maxBytesPerMsg = cfg.maxBytesPerMsg | 0;
        return this;
    }
    delay(cfg) {
        const b = this._boxes.get(this._currentBox);
        Object.assign(b.cfg.delay, cfg || {});
        return this;
    }
    fail(cfg) {
        const b = this._boxes.get(this._currentBox);
        Object.assign(b.cfg.fail, cfg || {});
        return this;
    }
    mirror(provider) {
        const b = this._boxes.get(this._currentBox);
        b.cfg.mirror = provider || null;
        return this;
    }
    viewer(cfg) {
        const c = cfg || {};
        const enable = c.enable === true;
        if (enable === true && this._viewer.enabled === false) {
            this._viewer.host = c.host || this._viewer.host || "127.0.0.1";
            this._viewer.port = typeof c.port === "number" ? c.port | 0 : 0;
            this._startViewer();
        } else if (enable === false && this._viewer.enabled === true) {
            this._stopViewer();
        }
        return this;
    }
    persist(cfg) {
        const b = this._boxes.get(this._currentBox);
        if (cfg && cfg.dir) b.cfg.persist.dir = String(cfg.dir);
        if (cfg && cfg.mode) b.cfg.persist.mode = String(cfg.mode);
        if (cfg && cfg.rotateAfter) b.cfg.persist.rotateAfter = cfg.rotateAfter;
        return this;
    }

    // ---- Introspection & tooling ------------------------------------------
    async *read(q) {
        const boxName = (q && q.box) || this._currentBox;
        const b = this._boxes.get(String(boxName)) || this._boxes.get(this._currentBox);
        const since = typeof q?.since === "number" ? q.since : null;
        const until = typeof q?.until === "number" ? q.until : null;
        const subj = q && q.subject ? q.subject : null;
        const has = q && q.has ? String(q.has) : null;
        const status = q && q.status ? String(q.status) : null;
        let i = 0;
        for (const msg of this._iterInbox(b)) {
            if (since && msg.ts < since) continue;
            if (until && msg.ts > until) continue;
            if (status && msg.status !== status) continue;
            if (subj) {
                if (subj instanceof RegExp) {
                    if (subj.test(msg.subject) === false) continue;
                } else {
                    if (String(msg.subject || "").indexOf(String(subj)) === -1) continue;
                }
            }
            if (has === "attachments" && (!msg.attachments || msg.attachments.length === 0)) continue;
            if (++i % 32 === 0) {
                await new Promise((r) => setImmediate(r));
            }
            yield JSON.parse(JSON.stringify(msg));
        }
    }
    async findOne(q) {
        for await (const m of this.read(q || {})) {
            return m;
        }
        return undefined;
    }
    async clear(q) {
        const boxName = (q && q.box) || this._currentBox;
        const b = this._boxes.get(String(boxName));
        if (!b) return { cleared: 0 };
        let cleared = 0;
        const keep = [];
        let ix = 0;
        for (const msg of this._iterInbox(b)) {
            let drop = false;
            if (q && q.before && msg.ts < (q.before | 0)) drop = true;
            if (q && q.status && String(q.status) === msg.status) drop = true;
            if (q && q.subject && q.subject instanceof RegExp && q.subject.test(msg.subject)) drop = true;
            if (q && q.subject && typeof q.subject === "string" && String(msg.subject || "").indexOf(q.subject) !== -1) drop = true;
            if (!drop) keep.push(msg);
            else cleared++;
            if (++ix % 32 === 0) await new Promise((r) => setImmediate(r));
        }
        b.ring = new Array(b.max);
        b.head = 0;
        b.tail = 0;
        b.count = 0;
        b.idx.byId.clear();
        for (const m of keep) this._ringPush(b, m, /*emit*/ false);
        this.emit("cleared", { box: boxName, count: cleared, reason: "clear" });
        return { cleared };
    }
    async export(q, destDir) {
        const dir = String(destDir || ".exports");
        await _ensureDir(dir);
        const mode = (q && q.mode) || "jsonl"; // 'jsonl' | 'eml'
        const boxName = (q && q.box) || this._currentBox;
        const jsonl = path.join(dir, `export-${boxName}-${Date.now()}.jsonl`);
        let wrote = 0;
        if (mode === "jsonl") {
            for await (const m of this.read(q || {})) {
                await _appendJSONL(jsonl, _safeJSONStringify(m));
                wrote++;
                if (wrote % 64 === 0) await new Promise((r) => setImmediate(r));
            }
            this.metrics.counters.debug_persist_total_jsonl = (this.metrics.counters.debug_persist_total_jsonl | 0) + wrote;
            return { mode: "jsonl", file: jsonl, count: wrote };
        } else {
            for await (const m of this.read(q || {})) {
                const emlPath = path.join(dir, `${m.id}.eml`);
                if (m._emlPath && await _fileExists(m._emlPath)) {
                    await _writeAtomic(emlPath, fs.createReadStream(m._emlPath));
                } else {
                    // rebuild MIME from stored normalized view (attachments re‑hydrated from temp files)
                    const n = this._rehydrateNormalized(m);
                    const emlStream = this._buildMime(n, { sign: false, preview: true });
                    const emlBuf = await _streamToBuffer(emlStream, this._security.maxBytes | 0);
                    await _writeAtomic(emlPath, emlBuf);
                }
                wrote++;
                if (wrote % 16 === 0) await new Promise((r) => setImmediate(r));
            }
            this.metrics.counters.debug_persist_total_eml = (this.metrics.counters.debug_persist_total_eml | 0) + wrote;
            return { mode: "eml", count: wrote, dir };
        }
    }
    record(opts) {
        const box = (opts && opts.box) || this._currentBox;
        this._recording = { box, items: [] };
        return this;
    }
      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}
    stop() {
        const out = this._recording ? this._recording.items.slice(0) : [];
        this._recording = null;
        return out;
    }
    async replay(fixtures, o) {
        const arr = Array.isArray(fixtures) ? fixtures : [];
        const mode = (o && o.speed) || "max"; // 'realtime' | 'max' | number (ms)
        let prevTs = null;
        let n = 0;
        for (const f of arr) {
            const b = this._boxes.get((o && o.box) || this._currentBox);
            const msg = Object.assign({ status: "ok", ts: Date.now() }, f);
            this._ringPush(b, msg, true);
            this.emit("replayed", { id: msg.id, box: b.name });
            n++;
            if (mode === "max") {
                if (n % 32 === 0) await new Promise((r) => setImmediate(r));
                continue;
            }
            if (typeof mode === "number") {
                await sleep(Math.max(0, mode | 0));
            } else {
                if (prevTs != null && typeof f.ts === "number") {
                    const d = Math.max(0, (f.ts | 0) - (prevTs | 0));
                    await sleep(d);
                }
                prevTs = f.ts || Date.now();
            }
        }
        return { replayed: n };
    }

    // ---- Transport override (does not send externally) ---------------------
    async _sendHTTP(n, ctx) {
        return this._capture(n, ctx);
    } // PATCH RULE A (plug capture)
    async _sendSMTP(n, ctx) {
        return this._capture(n, ctx);
    }

    // ---- Internal core -----------------------------------------------------
    async _capture(n, ctx) {
        const b = this._boxes.get(this._currentBox);
        const now = Date.now();

        // 1) latency injection
        const dcfg = b.cfg.delay;
        const min = dcfg.minMs | 0 || 0;
        const max = dcfg.maxMs | 0 || 0;
        if (max > 0 || min > 0) {
            const span = Math.max(0, max - min);
            const jitter = dcfg.jitter !== false ? Math.floor(this._rng() * (span + 1)) : span;
            const wait = Math.max(0, min + jitter);
            if (wait > 0) {
                this.metrics.counters.debug_dispatch_delay_ms = (this.metrics.counters.debug_dispatch_delay_ms | 0) + wait;
                await sleep(wait);
            }
        }

        // 2) failure injection
        const fcfg = b.cfg.fail;
        if (fcfg && typeof fcfg.rate === "number" && fcfg.rate > 0 && this._rng() < fcfg.rate) {
            const code = Array.isArray(fcfg.codes) && fcfg.codes.length ? fcfg.codes[Math.floor(this._rng() * fcfg.codes.length)] : "TRANSIENT";
            this.metrics.counters.debug_fail_injected_total = (this.metrics.counters.debug_fail_injected_total | 0) + 1;
            if (code === "PERMANENT" || code === "PERM" || code === "400") {
                const e = Object.assign(new Error("InjectedPermanentFailure"), { code: "400", transient: false });
                throw e;
            } else {
                const e = Object.assign(new Error("InjectedTransientFailure"), { code: code || "ECONNRESET", transient: true });
                throw e;
            }
        }

        // 3) redaction and message shaping (metadata only — bodies not logged)
        const redH = _applyHeaderRedaction(n.headers || {}, b.cfg.redact.headers);
        const redMeta = _applyPathRedaction(n.metadata || {}, b.cfg.redact.bodyPaths);

        // 4) attach capture tees (stream to temp when > threshold, compute sha256)
        const attThreshold = b.cfg.attThreshold | 0;
        const attachmentsMeta = [];
        if (Array.isArray(n.attachments) && n.attachments.length > 0) {
            for (const a of n.attachments) {
                if (!a || !a.stream || typeof a.stream.pipe !== "function") continue;
                const tee = new _TeeCapture({ threshold: attThreshold });
                a.stream.on("error", (e) => tee.destroy(e));
                a.stream.pipe(tee);
                a.stream = tee; // tee becomes the stream consumed by _buildMime
                // we will extract meta after MIME build completes
                attachmentsMeta.push({ a, tee });
            }
        }

        // 5) optional EML build for persistence/viewer (preview: same as Provider.preview)
        let emlBuf = null;
        let emlPath = null;
        const persistMode = b.cfg.persist && b.cfg.persist.mode ? String(b.cfg.persist.mode) : "auto";
        const wantEml = persistMode === "eml" || (persistMode === "auto" && b.cfg.persist && b.cfg.persist.dir);
        if (wantEml === true) {
            const emlStream = this._buildMime(n, { sign: false, preview: true });
            // NOTE: relies on Provider._buildMime behavior and maxBytes cap. :contentReference[oaicite:2]{index=2}
            emlBuf = await _streamToBuffer(emlStream, b.cfg.limit.maxBytesPerMsg | 0 || this._security.maxBytes | 0);
        }

        // 6) finalize attachments meta (after streams consumed by _buildMime)
        const attOut = [];
        for (const { a, tee } of attachmentsMeta) {
            const meta = tee.meta();
            attOut.push({
                filename: a.filename,
                contentType: a.contentType,
                cid: a.cid || null,
                inline: a.inline === true,
                bytes: meta.bytes | 0,
                sha256: meta.sha256,
                tempPath: meta.path || null,
            });
        }

        // 7) persist (JSONL, EML, auto)
        if (b.cfg.persist && b.cfg.persist.dir) {
            const outDir = path.resolve(String(b.cfg.persist.dir));
            await _ensureDir(outDir);
            const rotateAt = _parseRotate(b.cfg.persist.rotateAfter);
            if (persistMode === "eml") {
                const id = n.idempotencyKey;
                const file = path.join(outDir, `${id}.eml`);
                // PATCH RULE C (export EML using base MIME builder)
                await _writeAtomic(file, emlBuf != null ? emlBuf : Buffer.alloc(0));
                emlPath = file;
                this.metrics.counters.debug_persist_total_eml = (this.metrics.counters.debug_persist_total_eml | 0) + 1;
            } else {
                // JSONL (structured)
                const spool = path.join(outDir, `debug-${this._currentBox}.jsonl`);
                const line = _safeJSONStringify({
                    ts: now,
                    id: n.idempotencyKey,
                    box: this._currentBox,
                    from: n.from,
                    to: n.to,
                    cc: n.cc,
                    bcc: n.bcc,
                    subject: n.subject,
                    headers: redH,
                    tags: Object.assign({}, b.cfg.tags, Array.isArray(n.tags) ? { list: n.tags } : {}),
                    metadata: redMeta,
                    attachments: attOut,
                });
                await _appendJSONL(spool, line);
                try {
                    const st = fs.statSync(spool);
                    if (rotateAt > 0 && st.size > rotateAt) {
                        const rotated = spool.replace(/\.jsonl$/, `.${Date.now()}.jsonl`);
                        fs.rename(spool, rotated, () => {});
                        this.emit("rotated", { file: rotated });
                    }
                } catch {}
                this.metrics.counters.debug_persist_total_jsonl = (this.metrics.counters.debug_persist_total_jsonl | 0) + 1;
            }
        }

        // 8) store in memory ring (bounded, O(1))
        const stored = {
            id: n.idempotencyKey,
            box: this._currentBox,
            ts: now,
            status: "ok",
            from: n.from,
            to: n.to,
            cc: n.cc,
            bcc: n.bcc,
            subject: n.subject,
            headers: redH,
            textPreview: typeof n.text === "string" ? String(n.text).slice(0, 2048) : null,
            htmlPreview: typeof n.html === "string" ? String(n.html).slice(0, 2048) : null,
            tags: Object.assign({}, b.cfg.tags, Array.isArray(n.tags) ? { list: n.tags } : {}),
            metadata: redMeta,
            attachments: attOut,
            _emlPath: emlPath || null,
        };
        this._ringPush(b, stored, true);

        // PATCH RULE B (micro‑yield on heavy inserts)
        if ((b.count | 0) % 32 === 0) {
            await new Promise((r) => setImmediate(r));
        }

        if (this._recording && this._recording.box === this._currentBox) {
            this._recording.items.push(JSON.parse(JSON.stringify(stored)));
        }

        // 9) mirror (fire‑and‑forget; does not affect local result)
        if (b.cfg.mirror) {
            const mirror = b.cfg.mirror;
            const nForMirror = n; // normalized already
            const ctxMirror = Object.assign({}, ctx || {});
            // If caller did not supply ctx.mime, build one for SMTP mirrors to avoid re‑reading streams
            if (!ctxMirror.mime) {
                ctxMirror.mime = Readable.from(emlBuf || (await _streamToBuffer(this._buildMime(nForMirror, { sign: false, preview: true }), this._security.maxBytes | 0)));
            }
            // send async; do not await
            setImmediate(async () => {
                try {
                    const res = await mirror._dispatch(nForMirror, ctxMirror);
                    this.metrics.counters.debug_mirror_total_ok = (this.metrics.counters.debug_mirror_total_ok | 0) + 1;
                    this.emit("mirror:ok", { id: stored.id, result: res && res.status });
                } catch (e) {
                    this.metrics.counters.debug_mirror_total_err = (this.metrics.counters.debug_mirror_total_err | 0) + 1;
                    this.emit("mirror:err", { id: stored.id, error: e && e.message ? e.message : String(e) });
                }
            });
        }

        // 10) success envelope (Provider contract)
        const res = {
            id: n.idempotencyKey,
            provider: this.name,
            status: "ok",
            accepted: n.envelope && Array.isArray(n.envelope.to) ? n.envelope.to.slice(0) : [],
            rejected: [],
            headers: {},
        };
        this.metrics.counters.debug_msgs_total_ok = (this.metrics.counters.debug_msgs_total_ok | 0) + 1;
        this.emit("stored", { id: stored.id, box: this._currentBox });
        return res;
    }

    // ---- inbox/ring internals ----------------------------------------------
    _makeInbox(name) {
        const max = this._defaults.limit.maxInMemory | 0;
        return {
            name,
            ring: new Array(max),
            head: 0,
            tail: 0,
            count: 0,
            max,
            idx: { byId: new Map() },
            cfg: JSON.parse(JSON.stringify(this._defaults)),
        };
    }
    *_iterInbox(b) {
        if (!b || (b.count | 0) === 0) return;
        let i = 0;
        let p = b.head | 0;
        while (i < (b.count | 0)) {
            const m = b.ring[p];
            if (m) yield m;
            p = (p + 1) % (b.max | 0);
            i++;
        }
    }
    _ringPush(b, msg, emitEvict) {
        if ((b.count | 0) >= (b.max | 0)) {
            // evict oldest
            const old = b.ring[b.head];
            if (old && emitEvict === true) {
                this.emit("cleared", { box: b.name, count: 1, reason: "evict", id: old.id });
            }
            b.idx.byId.delete(old && old.id);
            b.head = (b.head + 1) % b.max;
            b.count = b.max | 0; // unchanged
        } else {
            b.count++;
        }
        b.ring[b.tail] = msg;
        b.idx.byId.set(msg.id, msg);
        b.tail = (b.tail + 1) % b.max;

        // soft back‑pressure signal when 90%+
        if ((b.count | 0) >= Math.floor((b.max | 0) * 0.9)) {
            this.emit("limit", { box: b.name, nearing: true, depth: b.count, cap: b.max });
        }
    }
    _rehydrateNormalized(m) {
        // Build a normalized message object suitable for _buildMime (attachments from temp paths)
        const makeAttStream = (it) => {
            return _fileStreamOrEmpty(it.tempPath);
        };
        return {
            envelope: { from: m.from && m.from.address ? m.from.address : (m.from && m.from.address) || "", to: Array.isArray(m.to) ? m.to.map((x) => x.address) : [] },
            from: m.from,
            to: m.to || [],
            cc: m.cc || [],
            bcc: m.bcc || [],
            subject: m.subject || "",
            text: m.textPreview || null,
            html: m.htmlPreview || null,
            attachments: Array.isArray(m.attachments) ? m.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, cid: a.cid || null, inline: a.inline === true, stream: makeAttStream(a) })) : [],
            headers: Object.assign({}, m.headers, { Date: new Date(m.ts).toUTCString(), "Message-ID": `<dbg.${m.ts}.${crypto.randomBytes(6).toString("hex")}@local>` }),
            tags: Array.isArray(m.tags && m.tags.list) ? m.tags.list.slice(0) : [],
            metadata: m.metadata || {},
            priority: "normal",
            scheduleAt: 0,
            idempotencyKey: m.id,
        };
    }

    // ---- tiny viewer (opt‑in) ----------------------------------------------
    _startViewer() {
        if (this._viewer.server) return;
        const srv = http.createServer(async (req, res) => {
            try {
                const u = new URL(req.url, `http://${req.headers.host}`);
                const box = u.searchParams.get("box") || this._currentBox;
                if (u.pathname === "/boxes") {
                    const list = Array.from(this._boxes.keys());
                    const body = JSON.stringify({ boxes: list });
                    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
                    res.end(body);
                    return;
                }
                if (u.pathname === "/messages") {
                    const q = { box };
                    const arr = [];
                    for await (const m of this.read(q)) {
                        arr.push({ id: m.id, ts: m.ts, subject: m.subject, from: m.from, to: m.to, status: m.status, attachments: (m.attachments || []).length });
                        if (arr.length % 64 === 0) await new Promise((r) => setImmediate(r));
                    }
                    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
                    res.end(JSON.stringify({ box, messages: arr }));
                    return;
                }
                if (u.pathname.startsWith("/eml/")) {
                    const id = decodeURIComponent(u.pathname.slice("/eml/".length));
                    const b = this._boxes.get(box);
                    const m = b && b.idx.byId.get(id);
                    if (!m) {
                        res.writeHead(404);
                        res.end("Not Found");
                        return;
                    }
                    res.writeHead(200, { "Content-Type": "message/rfc822; charset=binary", "Content-Disposition": `inline; filename="${id}.eml"` });
                    if (m._emlPath && await _fileExists(m._emlPath)) {
                        fs.createReadStream(m._emlPath).pipe(res);
                    } else {
                        const n = this._rehydrateNormalized(m);
                        this._buildMime(n, { sign: false, preview: true }).pipe(res);
                    }
                    return;
                }
                // default HTML
                if (u.pathname === "/") {
                    const html = `<!doctype html>
<meta charset="utf-8">
<title>DebugProvider Viewer</title>
<style>body{font-family: system-ui, sans-serif; margin:20px;} table{border-collapse:collapse;width:100%} th,td{border:1px solid #ddd;padding:8px} th{background:#f4f4f4;text-align:left}</style>
<h1>DebugProvider — Inbox: ${box}</h1>
<p><a href="/boxes">/boxes</a> · <a href="/messages?box=${encodeURIComponent(box)}">/messages</a></p>
<table><thead><tr><th>Time</th><th>ID</th><th>From</th><th>To</th><th>Subject</th><th>EML</th></tr></thead><tbody id="rows"></tbody></table>
<script>
(async function(){
  const box = new URL(location.href).searchParams.get("box") || "${this._currentBox}";
  const r = await fetch("/messages?box=" + encodeURIComponent(box));
  const j = await r.json();
  const rows = document.getElementById('rows');
  (j.messages||[]).forEach(m=>{
    const tr = document.createElement('tr');
    tr.innerHTML = "<td>"+ new Date(m.ts).toLocaleString() +"</td>"+
                   "<td>"+ m.id +"</td>"+
                   "<td>"+ (m.from && m.from.address || "") +"</td>"+
                   "<td>"+ (m.to && m.to.map(t=>t.address).join(", ")) +"</td>"+
                   "<td>"+ (m.subject||"") +"</td>"+
                   "<td><a href='/eml/"+ encodeURIComponent(m.id) +"?box="+ encodeURIComponent(j.box) +"'>open</a></td>";
    rows.appendChild(tr);
  });
})();</script>`;
                    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
                    res.end(html);
                    return;
                }
                res.writeHead(404);
                res.end("Not Found");
            } catch (e) {
                res.writeHead(500);
                res.end("Internal Error: " + (e && e.message ? e.message : String(e)));
            }
        });
        srv.listen(this._viewer.port, this._viewer.host, () => {
            const addr = srv.address();
            this._viewer.port = addr && addr.port ? addr.port : this._viewer.port;
            this._viewer.enabled = true;
        });
        this._viewer.server = srv;
    }
    _stopViewer() {
        if (!this._viewer.server) return;
        try {
            this._viewer.server.close(() => {});
        } catch {}
        this._viewer.server = null;
        this._viewer.enabled = false;
    }
}

module.exports = DebugProvider;


