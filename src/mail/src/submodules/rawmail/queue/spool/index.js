"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pipeline } = require("stream");

class Spool {
  constructor(cfg) {
    this.cfg = Object.assign({ dir: path.join(process.cwd(), "var", "spool") }, cfg || {});
    this._ready = false;
  }
  async init() {
    await fs.promises.mkdir(this.cfg.dir, { recursive: true });
    this._ready = true;
  }
  async writeStream(src) {
    if (this._ready === false) { await this.init(); }
    const tmp = path.join(this.cfg.dir, `.tmp-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`);
    const h = crypto.createHash("sha256");
    let bytes = 0;
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(tmp);
      src.on("data", (b) => { bytes += b.length; h.update(b); });
      src.on("error", reject);
      out.on("error", reject);
      out.on("finish", resolve);
      src.pipe(out);
    });
    const sha256 = h.digest("hex");
    const p1 = path.join(this.cfg.dir, sha256.slice(0, 2));
    const p2 = path.join(p1, sha256.slice(2, 4));
    await fs.promises.mkdir(p2, { recursive: true });
    const finalPath = path.join(p2, `${sha256}.eml`);
    await fs.promises.rename(tmp, finalPath);
    return { spoolPath: finalPath, sha256, bytes };
  }

  async prependHeaders(spoolPath, headerLines) {
    // atomic rewrite with small extra headers (keeps streaming friendliness for big bodies)
    const dir = path.dirname(spoolPath);
    const tmp = path.join(dir, `.hdr-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const head = Buffer.from(headerLines.map((l) => `${l}\r\n`).join("") + "\r\n", "utf8");
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(tmp);
      out.on("error", reject);
      out.on("finish", resolve);
      out.write(head);
      fs.createReadStream(spoolPath).pipe(out, { end: true });
    });
    await fs.promises.rename(tmp, spoolPath);
  }
}

module.exports = { Spool };


