"use strict";

/**
 * SendmailProvider — zero‑dependency, streamed local MTA transport (sendmail/postfix/exim/msmtp).
 * Integrates with Provider queue/rate/retry/idempotency/hooks/metrics. No shell, spawn only.
 *
 * Reuses Provider._buildMime() and hooks into _sendSMTP() like SMTPProvider.  References:
 * Provider base:  :contentReference[oaicite:1]{index=1}
 * SMTP provider:  :contentReference[oaicite:2]{index=2}
 */

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const Provider = require("../../provider");

function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;


class SendmailProvider extends Provider {
    constructor(opts) {
        const defaults = Object.assign(
            {
                name: "sendmail",
                // common install paths + PATH fallbacks
                bin: [
                    "/usr/sbin/sendmail",
                    "/usr/bin/sendmail",
                    "/usr/local/sbin/sendmail",
                    "/usr/local/bin/sendmail",
                    "/opt/homebrew/sbin/sendmail",
                    "/opt/homebrew/bin/sendmail",
                    "sendmail",
                    "/usr/local/bin/msmtp",
                    "/usr/bin/msmtp",
                    "msmtp",
                ],
                args: ["-t", "-i"],
                env: {},
                cwd: undefined,
                timeoutMs: 15000,
                maxBytes: 25 * 1024 * 1024,
                envelopeFrom: undefined,
                dsn: { notify: "failure,delay", ret: "full" },
                pool: { max: 8, idleMs: 30000 },
                security: { dropUid: null, dropGid: null },
            },
            opts || {}
        );

        // ensure Provider sees maxBytes cap (security surface) without removing user-provided security fields
        const baseOpts = Object.assign({}, defaults);
        baseOpts.security = Object.assign({}, (opts && opts.security) || {}, { maxBytes: Number(defaults.maxBytes) | 0 || 25 * 1024 * 1024 });

        super(baseOpts);

        this._cfg = defaults;
        this._binPath = null;
        this._binPromise = null;
        this._slots = { max: (defaults.pool && defaults.pool.max) | 0 || 8, active: 0, waiters: [] };

        // strip Bcc header before MIME build (privacy) – runs before Provider._buildMime()
        this.hooks({
            beforeDispatch: ({ normalized }) => {
                if (normalized && normalized.headers) {
                    for (const k of Object.keys(normalized.headers)) {
                        if (String(k).toLowerCase() === "bcc") {
                            delete normalized.headers[k];
                        }
                    }
                }
            },
        });

        // prime metrics counters (idempotent)
        const c = this.metrics.counters;
        c.mail_sendmail_spawn_total = c.mail_sendmail_spawn_total | 0;
        c.mail_sendmail_bytes_total = c.mail_sendmail_bytes_total | 0;
        c.mail_sendmail_success_total = c.mail_sendmail_success_total | 0;
        c.mail_sendmail_transient_total = c.mail_sendmail_transient_total | 0;
        c.mail_sendmail_permanent_total = c.mail_sendmail_permanent_total | 0;
        c.mail_sendmail_timeout_total = c.mail_sendmail_timeout_total | 0;
        if (!this.metrics.histograms.mail_sendmail_duration_ms) {
            this.metrics.histograms.mail_sendmail_duration_ms = [];
        }
    }



      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // Core transport hook selected by Provider._dispatch()
    async _sendSMTP(n, ctx) {
        // acquire concurrency slot (optional pool)
        const release = await this._acquireSlot();

        const start = Date.now();
        let bytesSent = 0;
        let timedOut = false;

        try {
            const mime = ctx && ctx.mime ? ctx.mime : this._buildMime(n, { sign: !!this._dkim });
            const bin = await this._resolveBin();
            const argv = this._buildArgs(n, bin);

            await this._runHook("beforeSpawn", { bin, argv, message: n, ctx });

            const child = spawn(bin, argv, {
                stdio: ["pipe", "ignore", "pipe"],
                cwd: this._cfg.cwd || undefined,
                env: this._makeEnv(),
                windowsHide: true,
                uid: Number(this._cfg.security && this._cfg.security.dropUid) || undefined,
                gid: Number(this._cfg.security && this._cfg.security.dropGid) || undefined,
            });

            this.metrics.counters.mail_sendmail_spawn_total = (this.metrics.counters.mail_sendmail_spawn_total | 0) + 1;

            // stderr collection + hook (line wise)
            let stderrBuf = "";
            const stderrMax = 64 * 1024;
            child.stderr.on("data", (chunk) => {
                const s = chunk.toString("utf8");
                stderrBuf += s;
                if (stderrBuf.length > stderrMax) {
                    stderrBuf = stderrBuf.slice(-stderrMax);
                }
                // split by newlines for hook
                let idx;
                while ((idx = stderrBuf.indexOf("\n")) !== -1) {
                    const line = stderrBuf.slice(0, idx).replace(/\r$/, "");
                    stderrBuf = stderrBuf.slice(idx + 1);
                    this._runHook("onChildStderr", { line }).catch(() => {});
                }
            });

            // back‑pressure aware pump (MIME -> child.stdin) with byte cap
            await new Promise((resolve, reject) => {
                const max = Number(this._cfg.maxBytes) | 0 || 25 * 1024 * 1024;
                const onData = (chunk) => {
                    bytesSent += chunk.length;
                    if (max && bytesSent > max) {
                        mime.off("data", onData);
                        mime.off("error", onErr);
                        mime.pause();
                        const e = Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX", transient: false });
                        child.stdin.destroy(e);
                        child.kill("SIGKILL");
                        reject(e);
                        return;
                    }
                    if (child.stdin.write(chunk) === false) {
                        mime.pause();
                        child.stdin.once("drain", () => mime.resume());
                    }
                };
                const onErr = (e) => {
                    child.stdin.destroy(e);
                    reject(e);
                };
                mime.on("data", onData);
                mime.once("error", onErr);
                mime.once("end", () => {
                    child.stdin.end();
                    resolve();
                });
                // start flowing
                mime.resume();
            });

            // timeout guard
            const timeoutMs = this._cfg.timeoutMs | 0 || 15000;
            const exitP = this._awaitExit(child, timeoutMs).catch((e) => {
                timedOut = e && e.code === "ETIMEOUT";
                throw e;
            });

            const res = await exitP;
            this.metrics.counters.mail_sendmail_bytes_total = (this.metrics.counters.mail_sendmail_bytes_total | 0) + (bytesSent | 0);

            const mapped = this._mapExit(n, res, timedOut);
            if (mapped && mapped.headers && mapped.headers["retry-after"]) {
                // Provider._dispatch already honors HTTP-style Retry-After; we keep it aligned.
            }
            await this._runHook("afterSpawn", { bin: this._binPath, argv, result: mapped });

            // success path
            if (mapped && mapped.status === "sent") {
                this.metrics.counters.mail_sendmail_success_total = (this.metrics.counters.mail_sendmail_success_total | 0) + 1;
                await this._runHook("onDeliver", mapped);
                return mapped;
            }

            // failure mapping throws; fallback (should not reach)
            return mapped;
        } catch (err) {
            if (err && err.code === "ETIMEOUT") {
                this.metrics.counters.mail_sendmail_timeout_total = (this.metrics.counters.mail_sendmail_timeout_total | 0) + 1;
                await this._runHook("onTimeout", { error: err });
            }
            const clsTransient = !!(err && err.transient === true);
            if (clsTransient === true) {
                this.metrics.counters.mail_sendmail_transient_total = (this.metrics.counters.mail_sendmail_transient_total | 0) + 1;
                await this._runHook("onTransientFail", { error: err });
            } else {
                this.metrics.counters.mail_sendmail_permanent_total = (this.metrics.counters.mail_sendmail_permanent_total | 0) + 1;
                await this._runHook("onPermanentFail", { error: err });
            }
            throw err;
        } finally {
            const dur = Date.now() - start;
            this.metrics.histograms.mail_sendmail_duration_ms.push(dur);
            release();
        }
    }

    // --- helpers -------------------------------------------------------------

    async _resolveBin() {
        if (this._binPath) {
            return this._binPath;
        }
        if (this._binPromise) {
            return this._binPromise;
        }
        const candidates = Array.isArray(this._cfg.bin) ? this._cfg.bin.slice(0) : [];
        if (process.platform === "win32") {
            // Prefer msmtp on Windows; sendmail rarely available
            candidates.unshift("msmtp.exe", "msmtp");
        }
        this._binPromise = (async () => {
            for (const c of candidates) {
                const p = await this._resolveOne(c).catch(() => null);
                if (p) {
                    this._binPath = p;
                    return p;
                }
            }
            const e = Object.assign(new Error("SendmailBinaryNotFound"), { code: "NOBIN", transient: false });
            throw e;
        })();
        return this._binPromise;
    }

    async _resolveOne(entry) {
        const name = String(entry || "").trim();
        if (name.length === 0) return null;

        const isAbs = path.isAbsolute(name);
        const tryPaths = [];

        if (isAbs) {
            tryPaths.push(name);
        } else {
            // search PATH
            const PATH = process.env.PATH || "";
            const parts = PATH.split(path.delimiter).filter(Boolean);
            const add = (n) => {
                for (const dir of parts) {
                    tryPaths.push(path.join(dir, n));
                }
            };
            if (process.platform === "win32") {
                if (name.endsWith(".exe") === false) add(name + ".exe");
            }
            add(name);
        }

        for (const p of tryPaths) {
            try {
                const st = await fs.promises.stat(p);
                if (st.isFile()) {
                    await fs.promises.access(p, fs.constants.X_OK).catch(() => {});
                    return p;
                }
            } catch (_) {}
        }
        return null;
    }

    _buildArgs(n, binPath) {
        const argv = Array.isArray(this._cfg.args) ? this._cfg.args.slice(0) : ["-t", "-i"];
        // envelope from
        if (this._cfg.envelopeFrom) {
            const from = this._sanitizeAddr(this._cfg.envelopeFrom, "envelopeFrom");
            argv.push("-f", from);
        } else if (n && n.envelope && n.envelope.from) {
            argv.push("-f", this._sanitizeAddr(n.envelope.from, "envelope.from"));
        }

        // DSN (best-effort; many MTAs support -N/-R)
        const dsn = this._cfg.dsn || {};
        if (dsn && dsn.notify) {
            argv.push("-N", String(dsn.notify));
        }
        if (dsn && dsn.ret) {
            argv.push("-R", String(dsn.ret));
        }

        // Explicit RCPTs (ensures Bcc rcpts are honored even if header removed)
        const rcpts = (n && n.envelope && Array.isArray(n.envelope.to) ? n.envelope.to : []).map((a) => this._sanitizeAddr(a, "envelope.to"));
        for (const r of rcpts) argv.push(r);

        return argv;
    }

    _makeEnv() {
        const env = Object.create(null);
        const base = this._cfg.env && typeof this._cfg.env === "object" ? this._cfg.env : {};
        // minimal, sanitized
        env.PATH = String(process.env.PATH || base.PATH || "");
        env.LANG = String(base.LANG || "C");
        env.LC_ALL = String(base.LC_ALL || "C");
        env.TZ = String(base.TZ || process.env.TZ || "UTC");
        if (process.platform === "win32") {
            if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
        }
        return env;
    }

    _sanitizeAddr(s, field) {
        const v = String(s || "").trim();
        if (v.length === 0) throw Object.assign(new Error(`ValidationError: ${field} required`), { transient: false });
        if (/[\r\n]/.test(v) === true) throw Object.assign(new Error(`PolicyViolationError: CRLF in ${field}`), { transient: false });
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw Object.assign(new Error(`ValidationError: invalid email in ${field}`), { transient: false });
        return v;
    }

    async _awaitExit(child, timeoutMs) {
        let timer = null;
        let killed = false;
        return await new Promise((resolve, reject) => {
            const onTimeout = () => {
                killed = true;
                try {
                    child.kill("SIGKILL");
                } catch {}
                reject(Object.assign(new Error("SendmailTimeout"), { code: "ETIMEOUT", transient: true }));
            };
            if (timeoutMs > 0) {
                timer = setTimeout(onTimeout, timeoutMs);
            }
            let stderr = "";
            child.stderr.on("data", (c) => {
                stderr += String(c || "");
            });
            child.on("error", (e) => {
                if (timer) clearTimeout(timer);
                reject(Object.assign(e || new Error("SendmailSpawnError"), { transient: true }));
            });
            child.on("close", (code, signal) => {
                if (timer) clearTimeout(timer);
                resolve({ code: typeof code === "number" ? code : null, signal: signal || null, stderr, killed });
            });
        });
    }

    _mapExit(n, res, timedOut) {
        if (timedOut === true) {
            throw Object.assign(new Error("SendmailTimeout"), { code: "ETIMEOUT", transient: true });
        }
        const code = res && typeof res.code === "number" ? res.code : null;
        const stderr = String((res && res.stderr) || "").trim();

        // Success
        if (code === 0) {
            return {
                id: n.idempotencyKey,
                provider: this.name,
                status: "sent",
                accepted: n && n.envelope && Array.isArray(n.envelope.to) ? n.envelope.to.slice(0) : [],
                rejected: [],
                headers: {},
            };
        }

        // Classify from code/text
        const text = stderr.toLowerCase();
        const isTransientCode = code === 64 || code === 65 || code === 67 || code === 75;
        const transientText = /defer|deferred|temporary|try again|temp.?fail|resources? temporarily|rate limit|grey.?list|gray.?list|over quota|timeout/.test(text);
        const permanentText = /\b55[0-9]\b|\b550\b|\b551\b|\b552\b|\b553\b|user unknown|no such user|mailbox unavailable|relay denied|host unknown/.test(text);

        // Parse Retry-After hints from text
        const hint = this._parseRetryHint(stderr);
        if (isTransientCode || transientText || (hint && hint.resetAt)) {
            const err = Object.assign(new Error(`SendmailTransient: ${stderr || "exit " + code}`), {
                code: "TEMPFAIL",
                transient: true,
            });
            if (hint && hint.resetAt) err.resetAt = hint.resetAt;
            return this._throw(err);
        }
        if (permanentText || (typeof code === "number" && code !== 0)) {
            const err = Object.assign(new Error(`SendmailPermanent: ${stderr || "exit " + code}`), {
                code: 550,
                transient: false,
            });
            return this._throw(err);
        }
        // default to transient (safer)
        const err = Object.assign(new Error(`SendmailUnknownFailure: ${stderr || "exit " + code}`), {
            code: "EUNKNOWN",
            transient: true,
        });
        return this._throw(err);
    }

    _parseRetryHint(s) {
        try {
            const m = String(s || "");
            // patterns like "in 30 seconds", "for 2 minutes", "retry after 5m"
            const re = /(in|after|for)\s+(\d{1,6})\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)/i;
            const mm = m.match(re);
            if (mm) {
                const n = Number(mm[2] || "0");
                const unit = (mm[3] || "s").toLowerCase();
                const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") && unit !== "ms" ? 60 : 1;
                const delayMs = Math.max(1, n * mult * 1000);
                return { resetAt: Date.now() + delayMs };
            }
            return null;
        } catch (_) {
            return null;
        }
    }

    _throw(e) {
        throw e;
    }

    async _acquireSlot() {
        if (this._slots.active < this._slots.max) {
            this._slots.active++;
            return () => {
                this._slots.active--;
                const next = this._slots.waiters.shift();
                if (next) next();
            };
        }
        await new Promise((resolve) => this._slots.waiters.push(resolve));
        this._slots.active++;
        return () => {
            this._slots.active--;
            const next = this._slots.waiters.shift();
            if (next) next();
        };
    }
}

module.exports = SendmailProvider;


