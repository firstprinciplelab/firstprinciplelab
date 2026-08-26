"use strict";

const https = require("https");
const { formatAddr } = require("../mime/builder");
const { idempotency } = require("../util/ids");

class MailgunDriver {
    constructor() {
        this._name = "mailgun";
        this._cfg = null;
    }
    name() {
        return this._name;
    }
    capabilities() {
        return { smtp: false, http: true, oauth2: false, dkim: false };
    }

    async init(config) {
        this._cfg = Object.assign({ host: "api.mailgun.net", timeout: 15000 }, config || {});
        if (!this._cfg.apiKey || !this._cfg.domain) throw new Error("Mailgun driver requires { apiKey, domain }");
    }

    async health() {
        return { status: this._cfg.apiKey ? "up" : "down" };
    }

    async send(mailMessage, context) {
        const dkim = context && context.dkim ? context.dkim : null;
        // Build MIME (DKIM already injected by MailMessage when enabled)
        const { stream, messageId } = await mailMessage.toMimeStream(dkim);
        const boundary = "----rn-mailgun-" + Math.random().toString(36).slice(2);
        const path = `/v3/${encodeURIComponent(this._cfg.domain)}/messages.mime`;
        const auth = "Basic " + Buffer.from("api:" + this._cfg.apiKey).toString("base64");

        const toList = (Array.isArray(mailMessage._to) ? mailMessage._to : []).map(formatAddr).join(", ");
        const fromStr = mailMessage._from ? formatAddr(mailMessage._from) : "";

        const prelude =
            `--${boundary}\r\nContent-Disposition: form-data; name="to"\r\n\r\n${toList}\r\n` +
            `--${boundary}\r\nContent-Disposition: form-data; name="from"\r\n\r\n${fromStr}\r\n` +
            (mailMessage._subject ? `--${boundary}\r\nContent-Disposition: form-data; name="subject"\r\n\r\n${mailMessage._subject}\r\n` : "") +
            `--${boundary}\r\nContent-Disposition: form-data; name="message"; filename="message.eml"\r\nContent-Type: application/octet-stream\r\n\r\n`;

        const trailer = `\r\n--${boundary}--\r\n`;

        const options = {
            host: this._cfg.host,
            method: "POST",
            path,
            headers: {
                Authorization: auth,
                "Content-Type": `multipart/form-data; boundary=${boundary}`,
                "X-Idempotency-Key": (mailMessage.headers && mailMessage.headers["X-Idempotency-Key"]) || idempotency(),
                Accept: "application/json",
            },
            timeout: this._cfg.timeout,
        };

        const resBody = await new Promise((resolve, reject) => {
            const req = https.request(options, (res) => {
                const chunks = [];
                res.on("data", (d) => chunks.push(d));
                res.on("end", () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") }));
            });
            req.on("error", reject);
            req.setTimeout(this._cfg.timeout, () => {
                req.destroy(new Error("timeout"));
            });

            req.write(prelude);
            stream.on("error", (e) => req.destroy(e));
            stream.on("end", () => {
                req.write(trailer);
                req.end();
            });
            stream.pipe(req, { end: false });
        });

        if (resBody.status >= 200 && resBody.status < 300) {
            // Mailgun returns JSON with "id": "<...@mailgun.org>"
            let parsedId = messageId.replace(/[<>]/g, "");
            try {
                const obj = JSON.parse(resBody.body);
                if (obj && obj.id) parsedId = String(obj.id);
            } catch (_) {}
            return { id: parsedId, provider: this._name, response: resBody.body };
        }
        throw new Error(`Mailgun send failed ${resBody.status}: ${resBody.body}`);
    }

    async close() {}
}

module.exports = { MailgunDriver };


