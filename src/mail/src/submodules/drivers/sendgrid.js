"use strict";

const https = require("https");
const { Readable } = require("stream");
const { idempotency } = require("../util/ids");

function addr(o) {
    return o ? (o.name ? { email: o.address, name: o.name } : { email: o.address }) : null;
}

async function collectBase64(att) {
    if (att.path) {
        const fs = require("node:fs/promises");
        const buf = await fs.readFile(att.path);
        return buf.toString("base64");
    }
    if (att.content) {
        const b = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content);
        return b.toString("base64");
    }
    if (att.contentStream) {
        const chunks = [];
        await new Promise((res, rej) =>
            att.contentStream
                .on("data", (d) => chunks.push(Buffer.from(d)))
                .on("end", res)
                .on("error", rej)
        );
        return Buffer.concat(chunks).toString("base64");
    }
    return "";
}

class SendGridDriver {
    constructor() {
        this._name = "sendgrid";
        this._cfg = null;
    }
    name() {
        return this._name;
    }
    capabilities() {
        return { smtp: false, http: true, oauth2: false, dkim: false };
    }

    async init(config) {
        this._cfg = Object.assign({ host: "api.sendgrid.com", timeout: 15000 }, config || {});
        if (!this._cfg.apiKey) throw new Error("SendGrid driver requires { apiKey }");
    }
    async health() {
        return { status: this._cfg.apiKey ? "up" : "down" };
    }

    async send(mailMessage /*, context*/) {
        // const to = mailMessage.to.map(a => ({ email: a.address, name: a.name || undefined }));
        // const cc = mailMessage.cc.map(a => ({ email: a.address, name: a.name || undefined }));
        // const bcc = mailMessage.bcc.map(a => ({ email: a.address, name: a.name || undefined }));

        const to = (mailMessage._to || []).map((a) => ({ email: a.address, name: a.name || undefined }));
        const cc = (mailMessage._cc || []).map((a) => ({ email: a.address, name: a.name || undefined }));
        const bcc = (mailMessage._bcc || []).map((a) => ({ email: a.address, name: a.name || undefined }));

        // const content = [];
        // if (mailMessage.text) content.push({ type:'text/plain', value: mailMessage.text });
        // if (mailMessage.html) content.push({ type:'text/html', value: mailMessage.html });

        const content = [];
        if (mailMessage._text) content.push({ type: "text/plain", value: mailMessage._text });
        if (mailMessage._html) content.push({ type: "text/html", value: mailMessage._html });

        const atts = [];
        for (const a of mailMessage.attachments.concat(mailMessage.inlines)) {
            const b64 = await collectBase64(a);
            atts.push({
                content: b64,
                filename: a.filename || "attachment",
                type: a.contentType || "application/octet-stream",
                disposition: a.inline === true ? "inline" : "attachment",
                content_id: a.cid || undefined,
            });
        }

        const payload = {
            from: mailMessage._from ? (mailMessage._from.name ? { email: mailMessage._from.address, name: mailMessage._from.name } : { email: mailMessage._from.address }) : undefined,
            reply_to: mailMessage._replyTo ? (mailMessage._replyTo.name ? { email: mailMessage._replyTo.address, name: mailMessage._replyTo.name } : { email: mailMessage._replyTo.address }) : undefined,
            personalizations: [{ to, cc: cc.length ? cc : undefined, bcc: bcc.length ? bcc : undefined, subject: mailMessage._subject }],
            content,
            attachments: atts.length ? atts : undefined,
            headers: mailMessage.headers && Object.keys(mailMessage.headers).length ? mailMessage.headers : undefined,
        };

        const body = JSON.stringify(payload);
        const opts = {
            host: this._cfg.host,
            method: "POST",
            path: "/v3/mail/send",
            headers: {
                Authorization: `Bearer ${this._cfg.apiKey}`,
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(body),
                "X-Idempotency-Key": (mailMessage.headers && mailMessage.headers["X-Idempotency-Key"]) || idempotency(),
                Accept: "application/json",
            },
            timeout: this._cfg.timeout,
        };

        const res = await new Promise((resolve, reject) => {
            const req = https.request(opts, (r) => {
                const chunks = [];
                r.on("data", (d) => chunks.push(d));
                r.on("end", () => resolve({ status: r.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") }));
            });
            req.on("error", reject);
            req.setTimeout(this._cfg.timeout, () => req.destroy(new Error("timeout")));
            req.end(body);
        });

        if (res.status >= 200 && res.status < 300) {
            // SendGrid usually returns 202 without an id; use Message-ID if present
            const id = mailMessage.headers && mailMessage.headers["Message-ID"] ? mailMessage.headers["Message-ID"].replace(/[<>]/g, "") : "";
            return { id, provider: this._name, response: res.body || String(res.status) };
        }
        throw new Error(`SendGrid send failed ${res.status}: ${res.body}`);
    }

    async close() {}
}

module.exports = { SendGridDriver };


