"use strict";

const net = require("net");
const tls = require("tls");
const { EventEmitter } = require("events");
const { MimeBuilder } = require("../mime/builder");
const { idempotency } = require("../util/ids");

function isTransient(code) {
    return code >= 400 && code < 500;
}
function isPermanent(code) {
    return code >= 500;
}

class LineReader {
    constructor(socket) {
        this.socket = socket;
        this.buf = "";
        this.queue = [];
        this.lines = [];
        socket.on("data", (d) => {
            this.buf += d.toString("utf8");
            this._drain();
        });
    }
    _drain() {
        for (;;) {
            const i = this.buf.indexOf("\r\n");
            if (i === -1) break;
            const line = this.buf.slice(0, i);
            this.buf = this.buf.slice(i + 2);
            const p = this.queue.shift();
            if (p) p.resolve(line);
            else this.lines.push(line);
        }
    }
    readLine(timeoutMs = 15000) {
        if (this.lines.length > 0) return Promise.resolve(this.lines.shift());
        return new Promise((resolve, reject) => {
            const t = setTimeout(() => {
                const idx = this.queue.indexOf(p);
                if (idx >= 0) this.queue.splice(idx, 1);
                reject(new Error("SMTP timeout"));
            }, timeoutMs);
            const p = {
                resolve: (x) => {
                    clearTimeout(t);
                    resolve(x);
                },
                reject,
            };
            this.queue.push(p);
            this._drain();
        });
    }
}

class SmtpConnection extends EventEmitter {
    constructor(options) {
        super();
        this.options = options;
        this.socket = null;
        this.reader = null;
        this.secure = false;
        this.capabilities = {};
        this.alive = false;
        this.idleTimer = null;
    }

    async connect() {
        if (this.alive === true) return;
        const { host, port, secure, timeout = 15000 } = this.options;
        const sock = secure ? tls.connect({ host, port, rejectUnauthorized: this.options.rejectUnauthorized !== false }) : net.connect({ host, port });
        this.socket = sock;
        this.reader = new LineReader(sock);
        sock.setTimeout(timeout);
        sock.on("timeout", () => sock.destroy(new Error("socket timeout")));
        await this._expectCode(); // banner
        await this._ehlo();
        if (this.capabilities.STARTTLS && secure !== true && this.options.requireTLS !== false) {
            await this._write("STARTTLS");
            await this._expect(220);
            await this._upgradeToTLS();
            await this._ehlo(); // re-ehlo after TLS
        }
        if (this.options.auth && (this.capabilities.AUTH || "").includes("PLAIN")) {
            await this._authPlain();
        } else if (this.options.auth && (this.capabilities.AUTH || "").includes("LOGIN")) {
            await this._authLogin();
        }
        this.alive = true;
        this._armIdle();
    }

    _armIdle() {
        if (this.idleTimer) clearTimeout(this.idleTimer);
        const idle = this.options.idleTimeout || 30_000;
        this.idleTimer = setTimeout(() => {
            this.quit().catch(() => {});
        }, idle);
        if (this.idleTimer.unref) this.idleTimer.unref();
    }

    async _upgradeToTLS() {
        const tlsSock = new tls.TLSSocket(this.socket, {
            isServer: false,
            secureContext: tls.createSecureContext(),
            rejectUnauthorized: this.options.rejectUnauthorized !== false,
        });
        this.socket = tlsSock;
        this.reader = new LineReader(tlsSock);
        this.secure = true;
    }

    async _ehlo() {
        const name = this.options.clientHostname || "localhost";
        await this._write(`EHLO ${name}`);
        const lines = await this._collectMultiline(250);
        this.capabilities = {};
        for (const ln of lines.slice(1)) {
            // e.g. "250-STARTTLS" or "250-AUTH PLAIN LOGIN"
            const v = ln.replace(/^250[- ]/, "").trim();
            const [k, ...rest] = v.split(" ");
            this.capabilities[k] = rest.join(" ").trim();
        }
    }

    async _authPlain() {
        const { user, pass } = this.options.auth;
        const token = Buffer.from(`\0${user}\0${pass}`).toString("base64");
        await this._write(`AUTH PLAIN ${token}`);
        await this._expect(235);
    }

    async _authLogin() {
        const { user, pass } = this.options.auth;
        await this._write(`AUTH LOGIN`);
        await this._expect(334); // username prompt
        await this._write(Buffer.from(user).toString("base64"));
        await this._expect(334); // password prompt
        await this._write(Buffer.from(pass).toString("base64"));
        await this._expect(235);
    }

    async send(envelope, mimeStream) {
        this._armIdle();
        await this._write(`MAIL FROM:<${envelope.from}>`);
        await this._expect(250);
        for (const rcpt of envelope.to) {
            await this._write(`RCPT TO:<${rcpt}>`);
            const { code } = await this._expectCode();
            if (code !== 250 && code !== 251) throw new Error(`RCPT failed: ${code}`);
        }
        await this._write("DATA");
        await this._expect(354);

        // Stream DATA with dot-stuffing + CRLF normalization
        await new Promise((resolve, reject) => {
            let lastWasCR = false;
            let lastByte = 0x0a; // assume LF initially to inject dot if needed
            const socket = this.socket;

            function writeDotStuffed(chunk) {
                for (let i = 0; i < chunk.length; i += 1) {
                    const byte = chunk[i];
                    // if line start and dot, stuff
                    const isLineStart = lastByte === 0x0a; // LF
                    if (isLineStart && byte === 0x2e) {
                        // '.'
                        socket.write(Buffer.from("."));
                    }
                    socket.write(Buffer.from([byte]));
                    lastByte = byte;
                }
            }

            const onData = (data) => {
                let buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
                // ensure CRLF: convert lone \n to \r\n
                buf = Buffer.from(buf.toString("utf8").replace(/\r?\n/g, "\r\n"), "utf8");
                writeDotStuffed(buf);
            };

            mimeStream.on("data", onData);
            mimeStream.on("error", reject);
            mimeStream.on("end", () => {
                // ensure message ends with CRLF
                if (lastByte !== 0x0a) this.socket.write("\r\n");
                this.socket.write(".\r\n", (err) => (err ? reject(err) : resolve()));
            });
        });

        const { code, text } = await this._expectCode();
        if (code !== 250) throw new Error(`DATA not accepted: ${code} ${text}`);
        return { code, text };
    }

    async rset() {
        try {
            await this._write("RSET");
            await this._expect(250);
        } catch (_) {}
    }
    async quit() {
        if (this.alive === false) return;
        try {
            await this._write("QUIT");
            await this._expect(221);
        } catch (_) {}
        if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
        if (this.socket) this.socket.destroy();
        this.alive = false;
    }

    async _write(line) {
        return new Promise((resolve, reject) => {
            this.socket.write(line + "\r\n", (err) => (err ? reject(err) : resolve()));
        });
    }

    async _expect(expected) {
        const line = await this.reader.readLine(this.options.timeout || 15000);
        const code = parseInt(line.slice(0, 3), 10);
        if (code !== expected) throw new Error(`Expected ${expected} got ${line}`);
        return line;
    }

    async _collectMultiline(expectCode) {
        const first = await this.reader.readLine(this.options.timeout || 15000);
        const code = parseInt(first.slice(0, 3), 10);
        if (code !== expectCode) throw new Error(`Expected ${expectCode} got ${first}`);
        const lines = [first];
        // if line has '-' after code, it's multiline
        if (first[3] === "-") {
            for (;;) {
                const l = await this.reader.readLine(this.options.timeout || 15000);
                lines.push(l);
                if (!l.startsWith(`${expectCode}-`)) break;
            }
        }
        return lines;
    }

    async _expectCode() {
        const line = await this.reader.readLine(this.options.timeout || 15000);
        const code = parseInt(line.slice(0, 3), 10);
        return { code, text: line };
    }
}

class SmtpPool {
    constructor(opts) {
        this.opts = opts;
        this.connections = [];
        this.max = opts.max || 4;
        this.min = opts.min || 0;
    }
    async acquire() {
        const alive = this.connections.find((c) => c.alive === true);
        if (alive) return alive;
        if (this.connections.length < this.max) {
            const c = new SmtpConnection(this.opts);
            await c.connect();
            this.connections.push(c);
            return c;
        }
        // simple wait (no queueing complexity for first cut)
        await new Promise((r) => setTimeout(r, 25));
        return this.acquire();
    }
    async close() {
        for (const c of this.connections) {
            await c.quit();
        }
        this.connections = [];
    }
}

class SmtpDriver {
    constructor() {
        this._pool = null;
        this._config = null;
        this._name = "smtp";
    }

    name() {
        return this._name;
    }
    capabilities() {
        return { smtp: true, http: false, oauth2: false, dkim: true };
    }

    async init(config) {
        this._config = config;
        this._pool = new SmtpPool({
            host: config.host,
            port: config.port || (config.secure ? 465 : 587),
            secure: config.secure || false,
            requireTLS: config.requireTLS !== false,
            rejectUnauthorized: config.rejectUnauthorized !== false,
            clientHostname: config.clientHostname || "localhost",
            auth: config.auth,
            min: (config.pool && config.pool.min) || 0,
            max: (config.pool && config.pool.max) || 4,
            idleTimeout: (config.pool && config.pool.idleTimeout) || 30000,
            timeout: config.timeout || 15000,
        });
    }

    async health() {
        try {
            const c = await this._pool.acquire();
            await c.rset();
            return { status: "up" };
        } catch (e) {
            return { status: "down", details: { error: e.message } };
        }
    }

    async send(mailMessage, context) {
        const dkimOpts = context && context.dkim ? context.dkim : null;
        const { stream, messageId } = await mailMessage.toMimeStream(dkimOpts);
        const envelope = mailMessage.buildEnvelope();
        const maxAttempts = (this._config.retries && this._config.retries.maxAttempts) || 3;
        let attempt = 0;
        let lastErr = null;

        while (attempt < maxAttempts) {
            attempt += 1;
            try {
                const conn = await this._pool.acquire();
                const res = await conn.send(envelope, stream);
                return {
                    id: messageId.replace(/[<>]/g, ""),
                    provider: "smtp",
                    response: res.text,
                };
            } catch (err) {
                lastErr = err;
                const code = parseInt(String(err.message).slice(0, 3), 10);
                if (code >= 500) break;
                const delay = Math.min(2000 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 100), 15000);
                await new Promise((r) => setTimeout(r, delay));
            }
        }
        throw lastErr || new Error("SMTP send failed");
    }

  

    async close() {
        if (this._pool) await this._pool.close();
    }
}

module.exports = { SmtpDriver };


