"use strict";

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

class DummyFileDriver {
    constructor() {
        this._name = "dummy_file";
        this._dir = null;
    }
    name() {
        return this._name;
    }
    capabilities() {
        return { smtp: false, http: false, oauth2: false, dkim: false };
    }
    async init(config) {
        this._dir = config.directory || path.join(process.cwd(), "outbox");
        await fsp.mkdir(this._dir, { recursive: true });
    }
    async health() {
        return { status: "up" };
    }
    async send(mailMessage) {
        const { stream, messageId } = await mailMessage.toMimeStream(null);
        const fname = path.join(this._dir, `${messageId.replace(/[<>]/g, "")}.eml`);
        const ws = fs.createWriteStream(fname);
        await new Promise((resolve, reject) => {
            stream.pipe(ws).on("finish", resolve).on("error", reject);
        });
        return { id: messageId.replace(/[<>]/g, ""), provider: this._name, response: { file: fname } };
    }
    async close() {}
}

module.exports = { DummyFileDriver };


