"use strict";

/**
 * Mailgun webhook payload:
 * { event: 'delivered'|'opened'|'clicked'|'failed'|..., recipient, id, message: { headers: { 'message-id': ... } }, ... }
 * https://documentation.mailgun.com/en/latest/user_manual.html#webhooks
 */

module.exports = function map(payload) {
  const list = Array.isArray(payload && payload["event-data"] ? [payload["event-data"]] : Array.isArray(payload) ? payload : [payload]).filter(Boolean);
  const out = [];
  for (const ed of list) {
    const msg = ed.message || {};
    const hdrs = msg.headers || {};
    const messageId = hdrs["message-id"] || hdrs["Message-Id"] || ed["Message-Id"] || ed.messageId || ed.id || null;
    const recips = ed.recipient ? [ed.recipient] : (Array.isArray(msg.to) ? msg.to : []).map(String);

    const evName = normalizeEvent(ed.event || ed.eventName || "");
    const ts = ed.timestamp ? (Number(ed.timestamp) * 1000) : Date.now();

    for (const r of recips.length ? recips : [null]) {
      out.push({
        id: ed.id || messageId || String(ts),
        providerMessageId: (ed.id || ed["Message-Id"] || messageId) || null,
        messageId,
        recipient: r,
        envelopeFrom: msg.sender || null,
        envelopeTo: r,
        event: evName,
        ts,
        campaignId: (ed.campaign && ed.campaign.id) || undefined,
        tags: Array.isArray(ed.tags) ? ed.tags : [],
        meta: buildMeta(ed),
      });
    }
  }
  return out;
};

function normalizeEvent(e) {
  const s = String(e || "").toLowerCase();
  if (s === "accepted") return "accepted";
  if (s === "queued") return "queued";
  if (s === "delivered") return "delivered";
  if (s === "opened" || s === "open") return "open";
  if (s === "clicked" || s === "click") return "click";
  if (s === "unsubscribed" || s === "unsubscribe") return "unsubscribe";
  if (s === "complained" || s === "spam") return "complaint";
  if (s === "failed" || s === "dropped") {
    // map soft/hard via severity
    return "bounce";
  }
  if (s === "temporary_failure" || s === "deferred") return "deferred";
  return s || "failed";
}
function buildMeta(ed) {
  const meta = { ip: ed.ip || undefined, userAgent: ed["user-agent"] || undefined, url: ed.url || undefined, raw: ed };
  if (ed["delivery-status"]) {
    const ds = ed["delivery-status"];
    meta.smtp = { dsn: ds.code, reply: ds.message, stage: ds.session || undefined };
    if (ds.retry) meta.retry = true;
  }
  if (ed["delivery-status"] && ed["severity"]) {
    const hard = String(ed.severity).toLowerCase() === "permanent";
    meta.bounce = { type: hard ? "hard" : "soft", code: ed["delivery-status"].code, reason: ed["delivery-status"].message };
  }
  return meta;
}


