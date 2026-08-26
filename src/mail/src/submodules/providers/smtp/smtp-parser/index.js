"use strict";


// src/submodules/providers/smtp/smtp-parser/index.js

/**
 * SMTP reply reader & parser (multiline 250- ... 250 ).
 * Non-blocking, event-loop friendly (micro-yield every ~128 lines).
 */
const { EventEmitter } = require("events");

class ReplyReader extends EventEmitter {
    constructor(socket) {
        super();
        // avoid process crash on unhandled 'error' if consumer doesn't attach a listener
        this.on("error", function noop() {});

        this.socket = socket;
        this._buf = Buffer.alloc(0);
        this._pending = null;
        this._lines = [];
        this._lineCount = 0;

        this._onData = (chunk) => {
            this._buf = Buffer.concat([this._buf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8")]);
            for (;;) {
                const idx = this._buf.indexOf("\r\n");
                if (idx === -1) break;
                const line = this._buf.slice(0, idx).toString("utf8");
                this._buf = this._buf.slice(idx + 2);
                this._lines.push(line);
                this._lineCount++;
                if ((this._lineCount & 127) === 0) {
                    setImmediate(() => {}); // micro-yield
                }
                if (this._pending && _isTerminalLine(line, this._pending.expect)) {
                    const res = _collectReply(this._lines);
                    const p = this._pending;
                    this._pending = null;
                    this._lines.length = 0;
                    p.resolve(res);
                }
            }
        };

        this._onError = (err) => {
            if (this._pending && this._pending.reject) this._pending.reject(err);
            this._pending = null;
            this.emit("error", err);
        };

        socket.on("data", this._onData);
        socket.on("error", this._onError);
        socket.on("close", () => {
            if (this._pending) {
                this._onError(new Error("SocketClosed"));
            } else {
                this.emit("closed");
            }
        });

    }

    /**
     * Read one SMTP reply (handles multiline). Resolves with:
     * { code, message, lines, enhanced, raw }
     */
    read(timeoutMs, expectedCode) {
        if (this._pending !== null) {
            return Promise.reject(Object.assign(new Error("ConcurrentReadError"), { code: "STATE" }));
        }
        return new Promise((resolve, reject) => {
            const to = setTimeout(() => {
                this._pending = null;
                reject(Object.assign(new Error("SMTPTimeout"), { code: "ETIMEDOUT" }));
            }, Math.max(1, timeoutMs | 0 || 8000));
            this._pending = {
                resolve: (res) => {
                    clearTimeout(to);
                    if (typeof expectedCode === "number" && res.code !== expectedCode) {
                        // do not force error; caller may want to classify
                    }
                    resolve(res);
                },
                reject: (e) => {
                    clearTimeout(to);
                    reject(e);
                },
                expect: expectedCode | 0 || null,
            };
            // If lines are already complete (rare), flush now:
            if (this._lines.length > 0) {
                const last = this._lines[this._lines.length - 1];
                if (_isTerminalLine(last, this._pending.expect)) {
                    const res = _collectReply(this._lines);
                    const p = this._pending;
                    this._pending = null;
                    this._lines.length = 0;
                    p.resolve(res);
                }
            }
        });
    }

    destroy() {
        try {
            this.socket.removeListener("data", this._onData);
            this.socket.removeListener("error", this._onError);
        } catch {}
    }
}

function _isTerminalLine(line, expect) {
    // 250-... for continuation; 250 ... for terminal (space).
    if (!line || line.length < 4) return false;
    const code = Number(line.slice(0, 3));
    const sep = line[3];
    if (!Number.isFinite(code)) return false;
    if (expect && code !== expect) {
        // still terminate on space; caller will classify
        return sep === " ";
    }
    return sep === " ";
}

function _collectReply(lines) {
    const raw = lines.join("\r\n");
    let code = 0;
    const msgs = [];
    for (const ln of lines) {
        const c = Number(ln.slice(0, 3));
        if (Number.isFinite(c)) code = c;
        msgs.push(ln.length > 4 ? ln.slice(4) : "");
    }
    const message = msgs.join("\n");
    const enhanced = _parseEnhanced(message);
    return { code, message, lines: lines.slice(0), enhanced, raw };
}

function _parseEnhanced(msg) {
    const m = /\b([245]\.\d\.\d)\b/.exec(String(msg || ""));
    return m ? m[1] : null;
}

module.exports = { ReplyReader, parseEnhanced: _parseEnhanced };


