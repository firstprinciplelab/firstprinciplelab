"use strict";


// src/submodules/providers/smtp/smtp-connection/index.js

/**
 * Low-level SMTP/ESMTP connection: EHLO, STARTTLS, AUTH, MAIL/RCPT, DATA/BDAT.
 * TLS defaults to v1.3. AUTH is only allowed on secure connections.
 *
 * Base Provider contract reference: src/submodules/provider/index.js  :contentReference[oaicite:0]{index=0}
 */

const net = require("net");
const tls = require("tls");
//const { pipeline, PassThrough } = require("stream");
const { pipeline, PassThrough, Writable } = require("stream"); // Provider base: src/submodules/provider/index.js  :contentReference[oaicite:0]{index=0}

const { ReplyReader, parseEnhanced } = require("../smtp-parser");
const { DotStuffTransform } = require("../smtp-dotstuff");

class SMTPConnection {
    constructor(target, cfg, emitter, metrics) {
        this.host = target.host;
        this.port = target.port | 0 || (target.secure === true ? 465 : 587);
        this.wantSecure = target.secure === true;
        this.secure = target.secure === true;
        this._timeouts = Object.assign({ connectMs: 8000, cmdMs: 8000, idleMs: 45000 }, cfg && cfg.timeouts);
        this._socket = null;
        this._rr = null;
        this._features = Object.create(null);
        this._authed = false;
        this._greeting = null;
        this._emitter = emitter || { emit() {} };
        this._metrics = metrics || { counters: {}, histograms: {} };
    }

    get features() {
        return Object.assign({}, this._features);
    }
    get authed() {
        return this._authed === true;
    }

    async connect(signal) {
        if (this._socket) return;
        const sock = this.wantSecure
            ? tls.connect({
                  host: this.host,
                  port: this.port,
                  servername: this.host,
                  minVersion: "TLSv1.3",
                  rejectUnauthorized: true,
                  ALPNProtocols: ["smtp"],
              })
            : net.connect({ host: this.host, port: this.port });

        this._socket = sock;
        this._rr = new ReplyReader(sock);
        // prevent unhandled 'error' on ReplyReader; surface via provider emitter
        this._rr.on("error", (e) => {
            try {
                this._emitter.emit && this._emitter.emit("error", e);
            } catch {}
        });

        if (signal && typeof signal.addEventListener === "function") {
            const onAbort = () => this.close(new Error("Aborted"));
            signal.addEventListener("abort", onAbort, { once: true });
            sock.once("close", () => {
                try {
                    signal.removeEventListener("abort", onAbort);
                } catch {}
            });
        }

        await _waitConnect(sock, this._timeouts.connectMs | 0 || 8000);

        // Read server greeting (220)
        const banner = await this._rr.read(this._timeouts.cmdMs | 0 || 8000);
        if ((banner.code | 0) !== 220) {
            throw _smtpErr("GreetingError", banner);
        }
        this._greeting = banner.message;
        this._metrics.counters.smtp_connect_total = (this._metrics.counters.smtp_connect_total | 0) + 1;
        this._emitter.emit("connected", { secure: this.secure === true, host: this.host, port: this.port });
    }

    async ehlo(name) {
        const id = String(name || "rawnode");
        let res = await this._cmd(`EHLO ${id}`, this._timeouts.cmdMs | 0 || 8000);
        if ((res.code | 0) === 250) {
            this._parseEhlo(res);
            return this._features;
        }
        // Fallback HELO
        res = await this._cmd(`HELO ${id}`, this._timeouts.cmdMs | 0 || 8000);
        if ((res.code | 0) !== 250) {
            throw _smtpErr("EHLO/HELO failed", res);
        }
        this._features = {};
        return this._features;
    }

    async starttls(requireTLS) {
        if (this.secure === true) return;
        const res = await this._cmd("STARTTLS", this._timeouts.cmdMs | 0 || 8000);
        if ((res.code | 0) !== 220) {
            if (requireTLS === true) {
                throw _smtpErr("STARTTLSPolicy", res, false);
            }
            return;
        }
        this._emitter.emit("starttls", { host: this.host });
        try {
            this._rr && this._rr.destroy();
        } catch {}

        const upgraded = tls.connect({
            socket: this._socket,
            servername: this.host,
            minVersion: "TLSv1.3",
            rejectUnauthorized: true,
            ALPNProtocols: ["smtp"],
        });
        this._socket = upgraded;
        this._rr = new ReplyReader(upgraded);
        // surface ReplyReader errors to provider emitter after STARTTLS as well
this._rr.on("error", (e) => { try { this._emitter.emit && this._emitter.emit("error", e); } catch {} });

        this.secure = true;
        this.wantSecure = true;
        // must EHLO again
        await this.ehlo("rawnode");
    }

    async auth(creds, features) {
        if (this.secure === false) {
            throw Object.assign(new Error("AUTH over plaintext is disabled"), { code: "POLICY", transient: false });
        }
        //const mechs = (features && features.auth) || [];
        const mechs = features && Array.isArray(features.auth) && features.auth.length ? features.auth : (this._features && this._features.auth) || [];

        // XOAUTH2
        if (creds && typeof creds.xoauth2 === "string" && mechs.indexOf("XOAUTH2") !== -1) {
            const tok = String(creds.xoauth2);
            const user = String((creds.user && creds.user) || "");
            const payload = Buffer.from(`user=${user}\x01auth=Bearer ${tok}\x01\x01`, "utf8").toString("base64");
            const res = await this._cmd(`AUTH XOAUTH2 ${payload}`, this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 235) throw _smtpErr("AuthFailed", res, false);
            this._authed = true;
            this._emitter.emit("authenticated", { mech: "XOAUTH2" });
            return;
        }
        // PLAIN
        if (creds && typeof creds.user === "string" && typeof creds.pass === "string" && mechs.indexOf("PLAIN") !== -1) {
            const authzid = "";
            const msg = Buffer.from(`${authzid}\x00${creds.user}\x00${creds.pass}`, "utf8").toString("base64");
            const res = await this._cmd(`AUTH PLAIN ${msg}`, this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 235) throw _smtpErr("AuthFailed", res, false);
            this._authed = true;
            this._emitter.emit("authenticated", { mech: "PLAIN" });
            return;
        }
        // LOGIN
        if (creds && typeof creds.user === "string" && typeof creds.pass === "string" && mechs.indexOf("LOGIN") !== -1) {
            let res = await this._cmd("AUTH LOGIN", this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 334) throw _smtpErr("AuthFailed", res, false);
            res = await this._cmd(Buffer.from(creds.user, "utf8").toString("base64"), this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 334) throw _smtpErr("AuthFailed", res, false);
            res = await this._cmd(Buffer.from(creds.pass, "utf8").toString("base64"), this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 235) throw _smtpErr("AuthFailed", res, false);
            this._authed = true;
            this._emitter.emit("authenticated", { mech: "LOGIN" });
            return;
        }
        throw Object.assign(new Error("NoSupportedAuth"), { code: "AUTH", transient: false });
    }

    /**
     * Send one message using DATA or BDAT (if CHUNKING present).
     * opts: { wantUtf8, sizeHint, dsn, ctx }
     */
    async send(n, opts) {
        const features = this._features || {};
        const wantUtf8 = opts && opts.wantUtf8 === true && features.utf8 === true;
        const sizeHint = (opts && opts.sizeHint) | 0 || 0;
        const dsn = opts && opts.dsn ? opts.dsn : null;
        const messageId = (n && n.headers && n.headers["Message-ID"]) || null;

        // MAIL FROM
        const mailParams = [];
        if (features.size && sizeHint > 0) mailParams.push(`SIZE=${sizeHint | 0}`);
        if (features.eightBitMime) mailParams.push("BODY=8BITMIME");
        if (wantUtf8 === true) mailParams.push("SMTPUTF8");
        if (dsn && dsn.ret) mailParams.push(`RET=${String(dsn.ret).toUpperCase() === "FULL" ? "FULL" : "HDRS"}`);
        if (dsn && (n.idempotencyKey || messageId)) {
            mailParams.push(`ENVID=${_q(String(n.idempotencyKey || messageId))}`);
        }
        let res = await this._cmd(`MAIL FROM:<${n.envelope.from}>${mailParams.length ? " " + mailParams.join(" ") : ""}`, this._timeouts.cmdMs | 0 || 8000);
        if (_isTransient(res)) throw _smtpErr("MAIL_FROM", res, true);
        if ((res.code | 0) >= 500) throw _smtpErr("MAIL_FROM", res, false);

        // RCPT TO (collect acceptance)
        const accepted = [];
        const rejected = [];
        for (const rcpt of n.envelope.to) {
            const rcptParams = [];
            if (dsn && Array.isArray(dsn.notify) && dsn.notify.length) {
                const u = dsn.notify.map((x) => String(x).toUpperCase()).filter(Boolean);
                rcptParams.push(`NOTIFY=${u.join(",")}`);
            }
            if (dsn && dsn.orcpt) {
                rcptParams.push(`ORCPT=rfc822;${dsn.orcpt}`);
            }
            const line = `RCPT TO:<${rcpt}>${rcptParams.length ? " " + rcptParams.join(" ") : ""}`;
            res = await this._cmd(line, this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) >= 200 && (res.code | 0) < 300) {
                accepted.push(rcpt);
                this._metrics.counters.smtp_rcpt_total_ok = (this._metrics.counters.smtp_rcpt_total_ok | 0) + 1;
            } else {
                rejected.push({ address: rcpt, code: res.code, enhanced: res.enhanced, message: res.message });
                this._metrics.counters.smtp_rcpt_total_fail = (this._metrics.counters.smtp_rcpt_total_fail | 0) + 1;
                if (_isTransient(res)) {
                    // Stop early on transient recipient issues to allow retry logic upstream
                    throw _smtpErr("RCPT_TO", res, true);
                }
            }
        }

        // If no recipients accepted => fail hard
        if (accepted.length === 0) {
            const e = new Error("NoRecipientsAccepted");
            e.code = "RCPT";
            e.transient = false;
            throw e;
        }

        // DATA vs BDAT
        const useChunking = features.chunking === true;
        let queueId = null;

        if (useChunking === true) {
            // Stream framed chunks via BDAT
            const src = (opts && opts.ctx && opts.ctx.mime) || new PassThrough();
            // Stream MIME in chunks of ~64KiB
            for await (const chunk of _chunker(src, 64 * 1024)) {
                const last = chunk.last === true;
                const header = `BDAT ${chunk.buf.length}${last ? " LAST" : ""}`;
                await this._writeRaw(header + "\r\n");
                await this._writeBuf(chunk.buf);
                if (last === true) {
                    const fin = await this._rr.read(this._timeouts.cmdMs | 0 || 120000);
                    if ((fin.code | 0) < 200 || (fin.code | 0) >= 400) {
                        if (_isTransient(fin)) throw _smtpErr("BDAT", fin, true);
                        throw _smtpErr("BDAT", fin, false);
                    }
                    queueId = _extractQueueId(fin.message) || queueId;
                }
            }
        } else {
            // DATA path
            res = await this._cmd("DATA", this._timeouts.cmdMs | 0 || 8000);
            if ((res.code | 0) !== 354) throw _smtpErr("DATA", res, _isTransient(res));
            const src = (opts && opts.ctx && opts.ctx.mime) || new PassThrough();
            await _pipeDotStuff(src, this._socket);
            await this._writeRaw("\r\n.\r\n");
            const fin = await this._rr.read(this._timeouts.cmdMs | 0 || 120000);
            if ((fin.code | 0) < 200 || (fin.code | 0) >= 400) {
                if (_isTransient(fin)) throw _smtpErr("DATA_END", fin, true);
                throw _smtpErr("DATA_END", fin, false);
            }
            queueId = _extractQueueId(fin.message) || queueId;
        }

        // QUIT is managed by pool/owner; do not close here.
        const status = rejected.length > 0 ? "partial" : "ok";
        this._metrics.counters.smtp_messages_total = (this._metrics.counters.smtp_messages_total | 0) + 1;
        return { id: queueId || messageId || n.idempotencyKey, provider: "smtp", status, accepted, rejected, features: this.features };
    }

    async quit() {
        try {
            await this._cmd("QUIT", this._timeouts.cmdMs | 0 || 4000);
        } catch {}
    }

    close(err) {
        try {
            if (this._rr) this._rr.destroy();
        } catch {}
        try {
            if (this._socket && this._socket.destroyed === false) this._socket.destroy(err);
        } catch {}
    }

    // ---- internals -----------------------------------------------------------

    async _cmd(line, timeoutMs) {
        await this._writeRaw(String(line) + "\r\n");
        return await this._rr.read(timeoutMs | 0 || 8000);
    }

    async _writeRaw(s) {
        if (!this._socket) throw Object.assign(new Error("NotConnected"), { code: "STATE" });
        await new Promise((resolve, reject) => {
            this._socket.write(s, (e) => (e ? reject(e) : resolve()));
        });
    }
    async _writeBuf(b) {
        if (!this._socket) throw Object.assign(new Error("NotConnected"), { code: "STATE" });
        await new Promise((resolve, reject) => {
            this._socket.write(b, (e) => (e ? reject(e) : resolve()));
        });
    }

    _parseEhlo(res) {
        const feats = { starttls: false, auth: [], pipelining: false, chunking: false, size: 0, eightBitMime: false, utf8: false };

        const lines = Array.isArray(res.lines) ? res.lines : [];
        for (const ln of lines) {
            const raw = String(ln || "");
            const s = raw.toUpperCase();
            const cap = s.replace(/^250[ -]/, "").trim(); // tolerate "250-" and "250 "

            if (cap.startsWith("STARTTLS")) feats.starttls = true;
            if (cap.startsWith("PIPELINING")) feats.pipelining = true;
            if (cap.startsWith("CHUNKING")) feats.chunking = true;
            if (cap.startsWith("8BITMIME")) feats.eightBitMime = true;
            if (cap.startsWith("SMTPUTF8")) feats.utf8 = true;

            if (cap.startsWith("SIZE")) {
                const m = /SIZE(?:\s+|=)(\d+)/i.exec(raw);
                feats.size = m ? Number(m[1]) : feats.size;
            }
            if (cap.startsWith("AUTH")) {
                const m = /AUTH(?:\s+|=)(.*)$/i.exec(raw);
                if (m) {
                    const mechs = m[1]
                        .trim()
                        .split(/\s+/)
                        .map((x) => x.trim().toUpperCase())
                        .filter(Boolean);
                    feats.auth = mechs;
                }
            }
        }

        if (feats.pipelining === true) this._emitter.emit("pipelining");
        this._features = feats;
        for (const k of Object.keys(feats)) {
            this._metrics.counters[`smtp_ehlo_features_total_${k}`] = (this._metrics.counters[`smtp_ehlo_features_total_${k}`] | 0) + 1;
        }
    }
}

function _extractQueueId(msg) {
    const m = /(queued as|id=)\s*([A-Za-z0-9\-._]+)/i.exec(String(msg || ""));
    return m ? m[2] : null;
}

function _smtpErr(where, reply, transient) {
    const err = new Error(`${where}: ${reply && reply.code ? reply.code : ""} ${reply && reply.message ? reply.message : ""}`.trim());
    err.code = reply && reply.code ? reply.code : "SMTP";
    err.enhanced = reply && reply.enhanced;
    err.reply = reply && reply.raw;
    err.transient = typeof transient === "boolean" ? transient : _isTransient(reply);
    return err;
}
function _isTransient(reply) {
    const c = reply && reply.code ? Number(reply.code) : 0;
    return c >= 400 && c < 500;
}

function _q(s) {
    return s.replace(/[\s<>]/g, "_").slice(0, 64);
}

async function _waitConnect(sock, ms) {
    if (sock.readyState === "open" || sock.authorized || sock.encrypted) return;
    await new Promise((resolve, reject) => {
        const to = setTimeout(() => {
            cleanup();
            reject(Object.assign(new Error("ConnectTimeout"), { code: "ETIMEDOUT" }));
        }, Math.max(1, ms | 0 || 8000));
        const onError = (e) => {
            cleanup();
            reject(e);
        };
        const onSecure = () => {
            cleanup();
            resolve();
        };
        const onConnect = () => {
            cleanup();
            resolve();
        };
        const cleanup = () => {
            clearTimeout(to);
            sock.removeListener("error", onError);
            sock.removeListener("secureConnect", onSecure);
            sock.removeListener("connect", onConnect);
        };
        sock.once("error", onError);
        sock.once("secureConnect", onSecure);
        sock.once("connect", onConnect);
    });
}

async function* _chunker(stream, chunkSize) {
    let buf = Buffer.alloc(0);
    for await (const piece of stream) {
        const add = Buffer.isBuffer(piece) ? piece : Buffer.from(String(piece), "utf8");
        buf = Buffer.concat([buf, add]);
        while (buf.length >= chunkSize) {
            const out = buf.subarray(0, chunkSize);
            buf = buf.subarray(chunkSize);
            yield { buf: out, last: false };
        }
    }
    if (buf.length > 0) {
        yield { buf, last: true };
    } else {
        // zero-length final chunk
        yield { buf: Buffer.alloc(0), last: true };
    }
}



function _pipeDotStuff(src, socket) {
    // Do NOT end the socket after piping the DATA body; we'll write <CRLF>.<CRLF> next.
    return new Promise((resolve, reject) => {
        const ds = new DotStuffTransform();
        const sink = new Writable({
            write(chunk, enc, cb) {
                // backpressure respected by socket.write callback
                socket.write(chunk, cb);
            },
            final(cb) {
                // intentionally no socket.end() here
                cb();
            },
        });
        pipeline(src, ds, sink, (err) => (err ? reject(err) : resolve()));
    });
}

module.exports = { SMTPConnection };


