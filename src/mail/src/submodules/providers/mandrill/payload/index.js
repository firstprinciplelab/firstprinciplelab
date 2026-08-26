"use strict";

// src/submodules/providers/mandrill/payload.js
// Zero‑dep streaming JSON builder for Mandrill HTTP API

const { Transform } = require("stream");

// Base64 encoder without newlines, safe for JSON strings
class B64JSONTransform extends Transform {
  constructor() {
    super();
    this._carry = Buffer.alloc(0);
  }
  _transform(chunk, enc, cb) {
    try {
      const data = Buffer.concat([this._carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8")]);
      const rem = data.length % 3;
      const body = rem ? data.subarray(0, data.length - rem) : data;
      if (body.length > 0) {
        const s = body.toString("base64");
        this.push(Buffer.from(s, "ascii"));
      }
      this._carry = rem ? data.subarray(data.length - rem) : Buffer.alloc(0);
      cb();
    } catch (e) {
      cb(e);
    }
  }
  _flush(cb) {
    try {
      if (this._carry.length > 0) {
        this.push(Buffer.from(this._carry.toString("base64"), "ascii"));
      }
      this._carry = Buffer.alloc(0);
      cb();
    } catch (e) {
      cb(e);
    }
  }
}

function _jsonStr(v) {
  return JSON.stringify(v == null ? "" : v);
}
function _jsonObj(o) {
  return JSON.stringify(o || {});
}
function _q(s) {
  return JSON.stringify(String(s == null ? "" : s));
}
function _has(x) {
  return !(x == null || (typeof x === "string" && x.length === 0));
}

// Convert scheduleAt/ISO → Mandrill "YYYY-MM-DD HH:mm:ss" or provided ISO if already in that format
function toMandrillSendAt(sendAtIso, scheduleAtMs) {
  if (typeof sendAtIso === "string" && sendAtIso.length > 0) {
    // Accept ISO; Mandrill also accepts "YYYY-MM-DD HH:mm:ss" UTC.
    try {
      const d = new Date(sendAtIso);
      if (Number.isFinite(d.getTime())) {
        return _fmtUtc(d);
      }
    } catch (_) {}
    return sendAtIso;
  }
  const ms = typeof scheduleAtMs === "number" && scheduleAtMs > 0 ? scheduleAtMs : 0;
  if (ms > 0) {
    return _fmtUtc(new Date(ms));
  }
  return null;
}
function _pad(n) {
  return String(n).padStart(2, "0");
}
function _fmtUtc(d) {
  return `${d.getUTCFullYear()}-${_pad(d.getUTCMonth() + 1)}-${_pad(d.getUTCDate())} ${_pad(d.getUTCHours())}:${_pad(
    d.getUTCMinutes()
  )}:${_pad(d.getUTCSeconds())}`;
}

// Build Mandrill recipients array from normalized fields
function _recipients(n) {
  const list = [];
  const push = (arr, type) => {
    if (Array.isArray(arr) === false) return;
    for (const r of arr) {
      list.push({ email: r && r.address ? r.address : "", name: r && r.name ? r.name : "", type });
    }
  };
  push(n.to, "to");
  push(n.cc, "cc");
  push(n.bcc, "bcc");
  return list;
}

// Write small string into dst respecting backpressure
function _write(dst, chunk, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted === true) {
      // Let upstream abort path handle destruction (caller side).
      resolve();
      return;
    }
    const ok = dst.write(chunk);
    if (ok === false) {
      dst.once("drain", resolve);
    } else {
      resolve();
    }
  });
}

// Stream attachment (base64 → JSON string value)
function _streamAttachment(a, dst, signal) {
  return new Promise((resolve, reject) => {
    const b64 = new B64JSONTransform();
    const onAbort = () => {
      b64.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true }));
    };
    if (signal && signal.aborted === true) {
      onAbort();
      resolve();
      return;
    }
    const cleanup = () => {
      if (signal && signal.removeEventListener) signal.removeEventListener("abort", onAbort);
    };
    if (signal && signal.addEventListener) signal.addEventListener("abort", onAbort, { once: true });

    b64.on("error", (e) => {
      cleanup();
      reject(e);
    });
    b64.on("end", () => {
      cleanup();
      resolve();
    });
    try {
      a.stream.once("error", (e) => {
        b64.destroy(e);
      });
      a.stream.pipe(b64).pipe(dst, { end: false });
    } catch (e) {
      cleanup();
      reject(e);
    }
  });
}

// Streaming JSON writer (attachments/images streamed)
async function writeMandrillJSON(n, opts, dst, signal, logger) {
  const recipients = _recipients(n);
  const hasHtml = typeof n.html === "string" && n.html.length > 0;
  const hasText = typeof n.text === "string" && n.text.length > 0;

  const atts = Array.isArray(n.attachments) ? n.attachments : [];
  const images = atts.filter((a) => a && a.inline === true);
  const files = atts.filter((a) => !a || a.inline !== true);

  // TOP: { "key": "...", ["template_name": "...","template_content":[...],] "message": { ... } , top-level extras ... }
  await _write(dst, `{"key":${_q(opts.apiKey)},`, signal);

  // Template prelude (for send-template.json) — keep thin mapping
  if (opts && opts.template && opts.template.name) {
    const t = opts.template;
    const model = (t && t.model) || {};
    // template_name + template_content (flattened from model)
    const tContent = Object.keys(model).map((k) => ({ name: String(k), content: String(model[k]) }));
    await _write(dst, `"template_name":${_q(t.name)},"template_content":${JSON.stringify(tContent)},`, signal);
  }

  // message: { from_*, to[], subject, headers, text/html, attachments, images, tags, metadata, merge flags }
  await _write(dst, `"message":{`, signal);

  // from fields
  await _write(dst, `"from_email":${_q(n.from && n.from.address)},`, signal);
  await _write(dst, `"from_name":${_q(n.from && n.from.name)},`, signal);

  // to
  await _write(dst, `"to":[`, signal);
  for (let i = 0; i < recipients.length; i++) {
    const r = recipients[i];
    const item = `{"email":${_q(r.email)},"name":${_q(r.name)},"type":${_q(r.type)}}`;
    await _write(dst, item + (i + 1 < recipients.length ? "," : ""), signal);
  }
  await _write(dst, `]`, signal);

  // subject
  if (_has(n.subject)) {
    await _write(dst, `,"subject":${_jsonStr(n.subject)}`, signal);
  }

  // headers
  if (n.headers && Object.keys(n.headers).length) {
    await _write(dst, `,"headers":${_jsonObj(n.headers)}`, signal);
  }

  // text/html
  if (hasText) await _write(dst, `,"text":${_jsonStr(n.text)}`, signal);
  if (hasHtml) await _write(dst, `,"html":${_jsonStr(n.html)}`, signal);

  // tags
  if (Array.isArray(n.tags) && n.tags.length > 0) {
    await _write(dst, `,"tags":${JSON.stringify(n.tags.map(String))}`, signal);
  }

  // metadata
  if (n.metadata && Object.keys(n.metadata).length) {
    await _write(dst, `,"metadata":${_jsonObj(n.metadata)}`, signal);
  }

  // attachments (files)
  if (files.length > 0) {
    await _write(dst, `,"attachments":[`, signal);
    for (let i = 0; i < files.length; i++) {
      const a = files[i];
      const contentType = a && a.contentType ? String(a.contentType) : "application/octet-stream";
      const name = a && a.filename ? String(a.filename) : "attachment";
      await _write(dst, `{"type":${_q(contentType)},"name":${_q(name)},"content":"`, signal);
      await _streamAttachment(a, dst, signal);
      await _write(dst, `"}` + (i + 1 < files.length ? "," : ""), signal);
    }
    await _write(dst, `]`, signal);
  }

  // images (inline, cid)
  if (images.length > 0) {
    await _write(dst, `,"images":[`, signal);
    for (let i = 0; i < images.length; i++) {
      const a = images[i];
      const contentType = a && a.contentType ? String(a.contentType) : "application/octet-stream";
      const name = a && a.cid ? String(a.cid) : a && a.filename ? String(a.filename) : "inline";
      await _write(dst, `{"type":${_q(contentType)},"name":${_q(name)},"content":"`, signal);
      await _streamAttachment(a, dst, signal);
      await _write(dst, `"}` + (i + 1 < images.length ? "," : ""), signal);
    }
    await _write(dst, `]`, signal);
  }

  // Merge vars (global only; per‑recipient can be layered by caller via template.model if desired)
  if (opts && opts.template && opts.template.model && Object.keys(opts.template.model).length) {
    const gvars = Object.keys(opts.template.model).map((k) => ({ name: String(k), content: String(opts.template.model[k]) }));
    await _write(dst, `,"merge":true,"merge_language":"handlebars","global_merge_vars":${JSON.stringify(gvars)}`, signal);
  }

  // close "message"
  await _write(dst, `}`, signal);

  // Top-level extras
  if (_has(opts.async)) await _write(dst, `,"async":${opts.async === true ? "true" : "false"}`, signal);
  if (_has(opts.ip_pool)) await _write(dst, `,"ip_pool":${_q(opts.ip_pool)}`, signal);
  if (_has(opts.subaccount)) await _write(dst, `,"subaccount":${_q(opts.subaccount)}`, signal);
  if (_has(opts.send_at)) await _write(dst, `,"send_at":${_q(opts.send_at)}`, signal);

  // END
  await _write(dst, `}\n`, signal);
}

// Map Mandrill HTTP response → normalized { id, accepted[], rejected[], ... } or { error }
function mapProviderResponse(res, body) {
  const code = Number(res && res.statusCode) | 0;

  // Mandrill error body convention: { status:"error", name, message, code }
  if ((body && body.status === "error") || code >= 400) {
    const err = new Error(
      (body && (body.message || body.name)) || `HTTP ${code}`
    );
    err.code = code || (body && typeof body.code === "number" ? body.code : 500);
    err.transient = err.code === 429 || err.code >= 500;

    const ra = (res && res.headers && (res.headers["retry-after"] || res.headers["Retry-After"])) || null;
    if (ra != null) {
      const n = Number(ra);
      if (Number.isFinite(n) && n > 0) {
        // Provider._dispatch honors retry-after hints.  :contentReference[oaicite:0]{index=0}
        return { error: err, resetAt: Date.now() + n * 1000, headers: res.headers || {} };
      }
      const dt = Date.parse(String(ra));
      if (Number.isFinite(dt)) {
        return { error: err, resetAt: dt, headers: res.headers || {} };
      }
    }
    return { error: err, headers: res.headers || {} };
  }

  // Success path
  const accepted = [];
  const rejected = [];
  let id = null;

  if (Array.isArray(body)) {
    for (const it of body) {
      const email = it && (it.email || it.rcpt) ? String(it.email || it.rcpt) : null;
      const status = it && it.status ? String(it.status) : "";
      const mid = it && (it._id || it.id) ? String(it._id || it.id) : null;
      if (id === null && mid) id = mid;

      if (status === "sent" || status === "queued" || status === "scheduled") {
        if (email) accepted.push(email);
      } else if (status === "rejected" || status === "invalid" || status === "bounced" || status === "failed") {
        if (email) rejected.push(email);
      }
    }
  } else if (body && body.id) {
    id = String(body.id);
  }

  const status =
    rejected.length > 0 ? (accepted.length > 0 ? "partial" : "rejected") : "ok";

  return { provider: "mandrill", id: id || "", status, accepted, rejected, raw: body, headers: res.headers || {} };
}

module.exports = {
  writeMandrillJSON,
  mapProviderResponse,
  toMandrillSendAt,
};


