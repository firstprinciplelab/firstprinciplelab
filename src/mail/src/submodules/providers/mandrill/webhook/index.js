"use strict";

// src/submodules/providers/mandrill/webhook.js
// Zero‑dep webhook verify + handler (HMAC), constant‑time compare, dedupe, fast ack

const crypto = require("crypto");
const { StringDecoder } = require("string_decoder");

// Simple TTL map for idempotency/deduplication
const _seen = new Map();
function _remember(k, ttlMs) {
  const exp = Date.now() + (ttlMs | 0 || 600000);
  _seen.set(k, exp);
  if (_seen.size > 10000) {
    // prune oldest ~25%
    const arr = Array.from(_seen.entries()).sort((a, b) => a[1] - b[1]);
    const cut = Math.floor(arr.length * 0.25);
    for (let i = 0; i < cut; i++) _seen.delete(arr[i][0]);
  }
}
function _seenBefore(k) {
  if (_seen.has(k) === false) return false;
  const exp = _seen.get(k) | 0;
  if (Date.now() > exp) {
    _seen.delete(k);
    return false;
  }
  return true;
}

function _timingSafeEq(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Default: HMAC-SHA256 of raw body; also accept common Mandrill header name
function verifyWebhook(headers, rawBody, { secret }) {
  const provided =
    (headers && (headers["x-mandrill-signature"] || headers["X-Mandrill-Signature"])) ||
    (headers && (headers["x-signature"] || headers["X-Signature"])) ||
    "";
  const mac = crypto.createHmac("sha256", String(secret || "")).update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8")).digest("base64");
  return _timingSafeEq(provided, mac);
}

function _parseFormURLEncoded(bodyStr) {
  const out = Object.create(null);
  const pairs = String(bodyStr || "").split("&");
  for (const p of pairs) {
    if (!p) continue;
    const i = p.indexOf("=");
    const k = i === -1 ? decodeURIComponent(p) : decodeURIComponent(p.slice(0, i).replace(/\+/g, " "));
    const v = i === -1 ? "" : decodeURIComponent(p.slice(i + 1).replace(/\+/g, " "));
    out[k] = v;
  }
  return out;
}

// Normalize Mandrill events
function _normalizeEvent(ev) {
  const msg = (ev && ev.msg) || {};
  const typ = String(ev && ev.event ? ev.event : (ev && ev.type) || "event").toLowerCase();
  let type = "event";
  if (typ === "delivered") type = "delivered";
  else if (typ === "open") type = "open";
  else if (typ === "click") type = "click";
  else if (typ === "spam") type = "spam";
  else if (typ === "reject") type = "reject";
  else if (typ === "unsubscribe" || typ === "unsub") type = "unsub";
  else if (typ === "hard_bounce" || typ === "soft_bounce" || typ === "bounce") type = "bounce";
  else if (typ === "deferral" || typ === "deferred") type = "deferred";
  else if (typ === "send" || typ === "queued") type = "accepted";

  const id = (msg && (msg._id || msg.id)) || ev._id || "";
  const ts = Number(ev && (ev.ts || ev.time)) || Date.now();
  const email = (ev && ev.email) || (msg && msg.email) || null;

  return {
    provider: "mandrill",
    type,
    id: String(id || ""),
    ts,
    email: email ? String(email) : null,
    tags: Array.isArray(msg && msg.tags) ? msg.tags.map(String) : [],
    metadata: (msg && msg.metadata && typeof msg.metadata === "object") ? Object.assign({}, msg.metadata) : {},
    raw: ev,
  };
}

function handleWebhook(req, res, { secret, onEvent, maxBytes, debounceMs }) {
  const cap = maxBytes | 0 || 1024 * 1024; // 1MB default
  const chunks = [];
  let size = 0;
  let verified = false;

  // Read raw body (no buffering beyond cap)
  req.on("data", (c) => {
    size += c.length;
    if (cap && size > cap) {
      res.statusCode = 413;
      res.end("oversize");
      req.destroy();
      return;
    }
    chunks.push(c);
  });

  req.on("end", () => {
    const raw = Buffer.concat(chunks);
    // Verify signature (HMAC) — constant-time compare
    try {
      verified = verifyWebhook(req.headers || {}, raw, { secret });
    } catch (_) {
      verified = false;
    }

    if (verified === false) {
      res.statusCode = 401;
      res.end("unauthorized");
      return;
    }

    // Ack fast; process downstream off the hot path
    res.statusCode = 202;
    res.end("accepted");

    // Process events
    setImmediate(() => {
      const ctype = String((req.headers && (req.headers["content-type"] || req.headers["Content-Type"])) || "").toLowerCase();
      let events = [];
      try {
        if (ctype.indexOf("application/json") !== -1) {
          const obj = JSON.parse(raw.toString("utf8"));
          if (Array.isArray(obj)) events = obj;
          else if (obj && Array.isArray(obj.mandrill_events)) events = obj.mandrill_events;
          else if (typeof obj.mandrill_events === "string") events = JSON.parse(obj.mandrill_events);
        } else {
          const form = _parseFormURLEncoded(raw.toString("utf8"));
          const me = form.mandrill_events;
          if (typeof me === "string") {
            events = JSON.parse(me);
          }
        }
      } catch (_) {
        events = [];
      }

      if (Array.isArray(events) === false) events = [];

      for (const ev of events) {
        try {
          const norm = _normalizeEvent(ev);
          const dedupeKey = norm.id + "::" + norm.type + "::" + (norm.ts | 0);
          if (_seenBefore(dedupeKey) === true) continue;
          _remember(dedupeKey, debounceMs | 0 || 10 * 60 * 1000);
          if (typeof onEvent === "function") {
            onEvent(norm);
          }
        } catch (_) {
          // swallow to keep webhook path robust
        }
      }
    });
  });

  req.on("error", () => {
    try {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end("error");
      }
    } catch (_) {}
  });
}

module.exports = {
  verifyWebhook,
  handleWebhook,
};


