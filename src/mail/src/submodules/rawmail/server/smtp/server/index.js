"use strict";

const net = require("net");
const tls = require("tls");
const crypto = require("crypto");
const { Readable, PassThrough, pipeline } = require("stream");
const { setTimeout: sleep } = require("timers/promises");
const { Spool } = require("../../../queue/spool");
const { Queue } = require("../../../queue/queue");
const { verifyDKIM } = require("../../../security/dkim/verify");
const { evaluateSPF } = require("../../../security/spf");
const { evaluateDMARC } = require("../../../security/dmarc");
const Logger = require("../../../observability/logger");

class SMTPServer {
  static async create(cfg = {}) {
    const s = new SMTPServer(cfg);
    await s._init();
    return s;
  }
  constructor(cfg) {
    this.cfg = Object.assign({
      listen: [{ host: "0.0.0.0", port: 25, tls: false }, { host: "0.0.0.0", port: 587, tls: false }, { host: "0.0.0.0", port: 465, tls: true }],
      name: "rawmail.local",
      maxSize: 25 * 1024 * 1024,
      starttls: true,
      requireTLS: false,
      auth: { enabled: true },
      tlsOptions: { minVersion: "TLSv1.2" },
    }, cfg || {});
    this.logger = new Logger("smtp");
    this.spool = new Spool(this.cfg.spool || {});
    this.queue = new Queue(this.cfg.queue || {}, this.logger);
    this._servers = [];
  }
  async _init() {
    await this.spool.init();
    await this.queue.init();
    for (let i = 0; i < this.cfg.listen.length; i++) {
      const l = this.cfg.listen[i];
      if (l.tls === true) {
        const server = tls.createServer(Object.assign({ requestCert: false }, this.cfg.tlsOptions), (socket) => this._onConn(socket, { secure: true }));
        server.listen(l.port, l.host);
        this._servers.push(server);
      } else {
        const server = net.createServer((socket) => this._onConn(socket, { secure: false }));
        server.listen(l.port, l.host);
        this._servers.push(server);
      }
    }
  }

  _onConn(socket, meta) {
    const peer = `${socket.remoteAddress || ""}:${socket.remotePort || 0}`;
    const session = new SMTPSession(socket, meta.secure === true, this);
    this.logger.info({ event: "connect", peer });
    session.start().catch((e) => {
      this.logger.error({ event: "session_error", peer, error: e && e.message ? e.message : String(e) });
      try { socket.destroy(); } catch (_e) {}
    });
  }

  async close() {
    for (let i = 0; i < this._servers.length; i++) {
      try { this._servers[i].close(); } catch (_e) {}
    }
    await this.queue.close();
  }
}

class SMTPSession {
  constructor(socket, secure, server) {
    this.socket = socket;
    this.secure = secure === true;
    this.server = server;

    this.helo = null;
    this.authUser = null;
    this.mailFrom = null;
    this.rcptTo = [];
    this.sizeDecl = 0;
    this.pipeline = false;
    this.have8bit = true;
    this.wantUtf8 = true;

    this._alive = true;
    this._writing = false;

    this.socket.setNoDelay(true);
    this.socket.on("error", () => {});
    this.socket.on("close", () => { this._alive = false; });
  }

  async start() {
    await this._write(`220 ${this.server.cfg.name} ESMTP RawMail ready`);
    let buf = "";
    this.socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, idx).replace(/\r$/, "");
        buf = buf.slice(idx + 1);
        this._handleLine(line).catch((e) => this._fail(e));
      }
    });
  }

  async _handleLine(line) {
    if (this._alive === false) { return; }
    const m = line.match(/^(\w+)(?:\s+(.*))?$/i);
    const cmd = m ? m[1].toUpperCase() : "";
    const arg = m ? m[2] || "" : "";
    if (cmd === "EHLO" || cmd === "HELO") {
      this.helo = arg.trim();
      const caps = [
        `250-${this.server.cfg.name}`,
        `250-PIPELINING`,
        `250-SIZE ${this.server.cfg.maxSize | 0}`,
        `250-8BITMIME`,
        `250-SMTPUTF8`,
        `250-DSN`,
      ];
      if (this.secure === false && this.server.cfg.starttls === true) {
        caps.push(`250-STARTTLS`);
      }
      if (this.server.cfg.auth && this.server.cfg.auth.enabled === true) {
        caps.push(`250-AUTH PLAIN LOGIN`);
      }
      caps.push(`250 OK`);
      await this._writeLines(caps);
      return;
    }
    if (cmd === "STARTTLS") {
      if (this.secure === true) {
        await this._write("454 TLS not available due to temporary reason");
        return;
      }
      if (this.server.cfg.starttls === false) {
        await this._write("454 TLS not available");
        return;
      }
      await this._write("220 Ready to start TLS");
      await this._upgradeToTLS();
      return;
    }
    if (cmd === "AUTH") {
      if (this.server.cfg.auth && this.server.cfg.auth.enabled === true) {
        const res = await this._handleAuth(arg);
        if (res === true) { await this._write("235 Authentication successful"); }
        else { await this._write("535 Authentication credentials invalid"); }
      } else {
        await this._write("503 AUTH not enabled");
      }
      return;
    }
    if (cmd === "MAIL") {
      // MAIL FROM:<address> [SIZE=n] [BODY=8BITMIME] [SMTPUTF8]
      const from = this._extractPath(arg);
      if (from.error) { await this._write("501 Syntax error in parameters"); return; }
      const size = this._readSize(arg);
      if (size > 0) { this.sizeDecl = size; }
      if ((this.sizeDecl | 0) > (this.server.cfg.maxSize | 0)) {
        await this._write("552 Message size exceeds fixed maximum message size");
        return;
      }
      this.mailFrom = from.path;
      this.rcptTo.length = 0;
      await this._write("250 OK");
      return;
    }
    if (cmd === "RCPT") {
      if (this.mailFrom == null) { await this._write("503 MAIL first"); return; }
      const to = this._extractPath(arg);
      if (to.error) { await this._write("501 Syntax error in parameters"); return; }
      this.rcptTo.push(to.path);
      await this._write("250 Accepted");
      return;
    }
    if (cmd === "DATA") {
      if (this.rcptTo.length === 0) { await this._write("503 RCPT first"); return; }
      await this._write("354 End data with <CR><LF>.<CR><LF>");
      await this._handleDATA();
      return;
    }
    if (cmd === "RSET") {
      this.mailFrom = null; this.rcptTo.length = 0; this.sizeDecl = 0;
      await this._write("250 OK");
      return;
    }
    if (cmd === "NOOP") { await this._write("250 OK"); return; }
    if (cmd === "QUIT") { await this._write("221 Bye"); try { this.socket.end(); } catch (_e) {} return; }
    await this._write("502 Command not implemented");
  }

  async _handleDATA() {
    const pass = new PassThrough();
    // stream limiter for max size
    let bytes = 0;
    const cap = this.server.cfg.maxSize | 0;
    pass.on("data", (b) => {
      bytes += b.length;
      if (cap > 0 && bytes > cap) {
        try { pass.destroy(Object.assign(new Error("EMAX"), { code: "EMAX" })); } catch (_e) {}
      }
    });

    // Dot-unstuffing + line normalization
    let buf = "";
    const onData = (chunk) => {
      buf += chunk.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) !== -1) {
        let line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        if (line.endsWith("\r") === true) { line = line.slice(0, -1); }
        if (line === ".") {
          this.socket.removeListener("data", onData);
          pass.end();
          this._afterDATA(bytes, pass).catch((e) => this._fail(e));
          return;
        }
        if (line.startsWith("..") === true) { line = line.slice(1); }
        pass.write(Buffer.from(line + "\r\n", "utf8"));
      }
    };
    this.socket.on("data", onData);
  }

  async _afterDATA(size, stream) {
    // Build minimal Received + A-R headers
    const now = new Date();
    const received = `Received: from ${this.helo || "unknown"} (${this.socket.remoteAddress}) by ${this.server.cfg.name} with ESMTP; ${now.toUTCString()}\r\n`;
    const headPrefix = Readable.from(Buffer.from(received, "utf8"));

    // Spool (stream headers prefix + message) with backpressure
    const combined = new PassThrough();
    pipeline(headPrefix, combined, (e) => { if (e) { combined.destroy(e); } });
    pipeline(stream, combined, (e) => { if (e) { combined.destroy(e); } });

    const { spoolPath, sha256, bytes } = await this.server.spool.writeStream(combined);

    // Lightweight DKIM/SPF/DMARC (best-effort; never blocks acceptance)
    let authres = `Authentication-Results: ${this.server.cfg.name}; `;
    try {
      const spf = await evaluateSPF(this.socket.remoteAddress, this.helo || "", this.mailFrom || "");
      authres += `spf=${spf.result} smtp.mailfrom=${spf.domain}; `;
    } catch (_e) { authres += `spf=temperror; `; }
    try {
      const dkim = await verifyDKIM(spoolPath, { capBytes: 256 * 1024 }); // header-only read
      authres += `dkim=${dkim.result}; `;
    } catch (_e) { authres += `dkim=none; `; }
    try {
      const dmarc = await evaluateDMARC(this.mailFrom || "", authres);
      authres += `dmarc=${dmarc.result};`;
    } catch (_e) { authres += `dmarc=none;`; }

    await this.server.spool.prependHeaders(spoolPath, [authres]);

    // Enqueue
    await this.server.queue.enqueueInbound({
      from: this.mailFrom,
      to: this.rcptTo.slice(0),
      size: bytes | 0,
      spoolPath,
      sha256,
      receivedAt: Date.now(),
      remote: { ip: this.socket.remoteAddress, helo: this.helo },
    });

    await this._write("250 OK queued");
    // Reset envelope for next transaction (PIPELINING)
    this.mailFrom = null; this.rcptTo.length = 0; this.sizeDecl = 0;
  }

  async _upgradeToTLS() {
    const ctx = tls.createSecureContext(this.server.cfg.tlsOptions || {});
    const plain = this.socket;
    const secure = new tls.TLSSocket(plain, { isServer: true, secureContext: ctx });
    await new Promise((resolve, reject) => {
      secure.once("secureConnect", resolve);
      secure.once("error", reject);
    });
    // Swap socket handlers
    plain.removeAllListeners("data");
    this.socket = secure;
    this.secure = true;
  }

  _extractPath(arg) {
    const m = arg.match(/<(.*)>/);
    if (!m) { return { error: true }; }
    return { path: m[1] };
  }

  _readSize(arg) {
    const m = arg.match(/\bSIZE=(\d+)\b/i);
    const n = m ? Number(m[1]) : 0;
    return Number.isFinite(n) === true ? n : 0;
  }

  async _write(line) {
    return new Promise((resolve, reject) => {
      const s = String(line) + "\r\n";
      this.socket.write(s, (e) => (e ? reject(e) : resolve()));
    });
  }
  async _writeLines(lines) {
    for (let i = 0; i < lines.length; i++) { await this._write(lines[i]); }
  }
  _fail(e) {
    try { this._write("451 Requested action aborted: local error").catch(() => {}); } catch (_e) {}
    try { this.socket.destroy(); } catch (_e) {}
  }
}

module.exports = { SMTPServer };


