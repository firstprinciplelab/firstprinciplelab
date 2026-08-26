// src/live/src/spa/MemoryHttp.js
"use strict";

import { EventEmitter } from "events";

export function renderUrlToHtml(kernel, url, options = {}) {
  // Back-compat: allow cookie string as 3rd argument
  const opt = (typeof options === "string") ? { cookie: options } : (options || {});

  return new Promise((resolve, reject) => {
    const headers = Object.assign({}, opt.headers || {});
    const cookie = typeof opt.cookie === "string" ? opt.cookie : "";
    if (cookie) headers.cookie = cookie;

    // Critical: enables Response.render() SPA/SDSPA payload mode.
    // Keep the legacy RawPress header and add the formal RawNode SDSPA aliases.
    if (opt.spa === true || opt.sdspa === true) {
      headers["x-rawpress-spa"] = "1";
      headers["x-rawnode-spa"] = "1";
      headers["x-rawnode-sdspa"] = "1";
      headers["x-requested-with"] = "RawNodeSDSPA";
    }

    const rawReq = {
      method: typeof opt.method === "string" ? opt.method : "GET",
      url: String(url || "/"),
      headers,
      socket: opt.socket || { remoteAddress: "127.0.0.1", remotePort: 0 },
    };

    const res = new MemoryResponse();

    res.once("finish", () => resolve({ html: res.body, statusCode: res.statusCode, headers: res.headers }));
    try {
      kernel.handle(rawReq, res);
    } catch (e) {
      reject(e);
    }
  });
}

class MemoryResponse extends EventEmitter {
  constructor() {
    super();
    this.statusCode = 200;
    this.headers = {};
    this.body = "";
    this.headersSent = false;
  }

  setHeader(k, v) {
    this.headers[String(k).toLowerCase()] = v;
  }
  getHeader(k) {
    return this.headers[String(k).toLowerCase()];
  }
  write(chunk) {
    this.body += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
  }
   writeHead(statusCode, headers = {}) {
    this.statusCode = statusCode || this.statusCode;
    for (const k in headers) this.setHeader(k, headers[k]);
    this.headersSent = true;
  }

  end(chunk = "") {
    if (chunk) this.write(chunk);
    this.headersSent = true;
    this.emit("finish");
  }

}
