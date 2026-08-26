"use strict";

const fs = require("fs");
const path = require("path");
const { MimeBuilder } = require("../mime/builder");
const { sanitizeHeaderName, sanitizeHeaderValue, parseAddress, ensureArray } = require("../util/validation");
const { messageId } = require("../util/ids");

class MailMessage {
    constructor() {
        // Internal state (underscored) so fluent methods remain callable
        this._from = null;
        this._sender = null;
        this._replyTo = null;
        this._to = [];
        this._cc = [];
        this._bcc = [];
        this._subject = "";
        this._text = "";
        this._html = "";

        this.headers = {};
        this.attachments = [];
        this.inlines = [];
        this.tags = [];
        this.metadata = {};
        this.dkim = null;
        this.generatedMessageId = null;
    }

    static from(addr, opts) {
        const msg = new MailMessage();
        return msg.from(addr, opts);
    }

    _parseAndAssign(field, addr, opts) {
        const parsed = typeof addr === "string" ? parseAddress(addr) : parseAddress(addr.address || addr.email);
        const name = (opts && opts.name) || parsed.name || (addr && addr.name) || "";
        this[field] = { name, address: parsed.address };
        return this;
    }

    from(addr, opts) {
        return this._parseAndAssign("_from", addr, opts);
    }
    sender(addr) {
        return this._parseAndAssign("_sender", addr);
    }
    replyTo(addr) {
        return this._parseAndAssign("_replyTo", addr);
    }

    to(addr, meta) {
        const p = typeof addr === "string" ? parseAddress(addr) : parseAddress(addr.address || addr.email);
        this._to.push({ name: (meta && meta.name) || p.name || (addr && addr.name) || "", address: p.address });
        return this;
    }
    cc(addr) {
        const p = typeof addr === "string" ? parseAddress(addr) : parseAddress(addr.address || addr.email);
        this._cc.push(p);
        return this;
    }
    bcc(addr) {
        const p = typeof addr === "string" ? parseAddress(addr) : parseAddress(addr.address || addr.email);
        this._bcc.push(p);
        return this;
    }

    subject(s) {
        this._subject = String(s || "");
        return this;
    }
    text(s) {
        this._text = String(s || "");
        return this;
    }
    html(s) {
        this._html = String(s || "");
        return this;
    }

    header(name, value) {
        const n = sanitizeHeaderName(name);
        const v = sanitizeHeaderValue(value);
        if (!n) return this;
        this.headers[n] = v;
        return this;
    }

    attach(input) {
        // input: { content|contentStream|path|url, filename?, contentType?, cid?, inline? }
        const a = Object.assign({}, input);
        if (a.path && !a.content && !a.contentStream) {
            a.filename = a.filename || path.basename(a.path);
            a.contentStream = fs.createReadStream(a.path);
        }
        this.attachments.push(a);
        return this;
    }

    attachFile(filepath, opts) {
        return this.attach(Object.assign({ path: filepath }, opts || {}));
    }

    inline(input) {
        const a = Object.assign({}, input, { inline: true });
        if (!a.cid) a.cid = `cid.${Date.now().toString(36)}@inline`;
        if (a.path && !a.content && !a.contentStream) {
            a.filename = a.filename || path.basename(a.path);
            a.contentStream = fs.createReadStream(a.path);
        }
        this.inlines.push(a);
        return this;
    }

    tag(t) {
        this.tags.push(String(t));
        return this;
    }
    meta(k, v) {
        this.metadata[k] = v;
        return this;
    }

    buildEnvelope() {
        const from = this._sender ? this._sender.address : this._from ? this._from.address : "";
        const to = [...this._to, ...this._cc, ...this._bcc].map((a) => a.address);
        return { from, to };
    }

    async toMimeStream(dkim) {
        // Ensure Message-ID header exists before building MIME
        if (!this.headers["Message-ID"]) {
            const dom = this._from ? this._from.address.split("@")[1] : "localhost";
            this.generatedMessageId = require("../util/ids").messageId(dom);
            this.headers["Message-ID"] = this.generatedMessageId;
        }

        // Build MIME exactly once so messageId is defined for all branches
        const builder = new (require("../mime/builder").MimeBuilder)(this);
        const built = builder.build();
        const stream = built.stream;
        const msgId = built.messageId;

        // DKIM (only if a non-empty private key is provided)
        if (dkim && dkim.privateKeyPem && dkim.privateKeyPem.length > 0) {
            if (dkim.streaming === true) {
                // Streaming DKIM: spool + inject without buffering whole MIME in RAM
                const { spoolAndSign } = require("../security/dkim_stream");
                const signed = await spoolAndSign(stream, dkim); // { stream }
                return { stream: signed.stream, messageId: msgId };
            }

            // Buffer-mode DKIM (original behavior)
            const chunks = [];
            await new Promise((resolve, reject) => {
                stream.on("data", (d) => chunks.push(Buffer.from(d)));
                stream.on("error", reject);
                stream.on("end", resolve);
            });
            const raw = Buffer.concat(chunks);
            const { sign } = require("../security/dkim");
            const signed = sign(
                {
                    domain: dkim.domain,
                    selector: dkim.selector,
                    privateKeyPem: dkim.privateKeyPem,
                    algorithm: dkim.algorithm || "rsa-sha256",
                    headers: dkim.headers,
                },
                raw
            );
            const headEnd = raw.indexOf("\r\n\r\n");
            const withDkim = Buffer.concat([raw.slice(0, headEnd), Buffer.from("\r\n" + signed.headerLine + "\r\n"), raw.slice(headEnd + 2)]);
            return { stream: require("stream").Readable.from(withDkim), messageId: msgId };
        }

        // No DKIM
        return { stream, messageId: msgId };
    }
}

module.exports = { MailMessage };


