"use strict";

/**
 * Streaming SMTP DSN parser (tolerant).
 * Input: raw text DSN string or object with { raw }.
 * Output: CanonicalEvent[] (bounce/delivered/deferred) per Final-Recipient.
 */

module.exports = function map(payload) {
  const raw = typeof payload === "string" ? payload : (payload && payload.raw) ? String(payload.raw) : "";
  const lines = raw.split(/\r?\n/);
  const fields = Object.create(null);
  for (const ln of lines) {
    const m = ln.match(/^([\w-]+):\s*(.*)$/);
    if (m) {
      const k = m[1].toLowerCase();
      const v = m[2];
      if (!fields[k]) fields[k] = [];
      fields[k].push(v);
    }
  }
  const action = pick(fields["action"]);
  const status = pick(fields["status"]) || pick(fields["status-code"]);
  const diag = pick(fields["diagnostic-code"]);
  const recipient = pick(fields["final-recipient"]) || pick(fields["original-recipient"]);
  const mid = pick(fields["original-message-id"]) || pick(fields["message-id"]);

  const ev = normalize(action, status);
  const ts = Date.now();

  return [{
    id: mid || String(ts),
    providerMessageId: mid,
    messageId: mid,
    event: ev,
    ts,
    recipient: (recipient && recipient.split(";").pop().trim()) || null,
    envelopeFrom: null,
    envelopeTo: (recipient && recipient.split(";").pop().trim()) || null,
    meta: { smtp: { dsn: status, reply: diag, stage: "dsn" }, bounce: ev === "bounce" ? { type: /^5\./.test(status) ? "hard" : "soft", code: status, reason: diag } : undefined, raw }
  }];
};

function pick(a){ return Array.isArray(a) && a.length ? a[0] : undefined; }
function normalize(action, status) {
  const a = String(action||"").toLowerCase();
  if (a === "delivered") return "delivered";
  if (a === "failed") return "bounce";
  if (a === "delayed") return "deferred";
  if (/^5\./.test(String(status||""))) return "bounce";
  if (/^4\./.test(String(status||""))) return "deferred";
  return "failed";
}


