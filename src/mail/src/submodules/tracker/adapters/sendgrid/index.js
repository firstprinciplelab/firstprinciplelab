"use strict";

/**
 * SendGrid event webhook (array of events)
 * Each item: { event: 'processed'|'deferred'|'delivered'|'open'|'click'|'spamreport'|'unsubscribe'|'bounce'|'dropped'|..., email, sg_message_id, timestamp, url, useragent, ... }
 */

module.exports = function map(payload) {
  const arr = Array.isArray(payload) ? payload : (payload && payload.batch ? payload.batch : [payload]).filter(Boolean);
  const out = [];
  for (const it of arr) {
    const ev = normalizeEvent(it.event);
    const ts = Number(it.timestamp) * 1000 || Date.now();
    const pid = it.sg_message_id ? String(it.sg_message_id).split(".")[0] : null;
    const mid = it["Message-Id"] || it.messageId || null;
    const rcpt = it.email || it.recipient || null;

    out.push({
      id: pid || mid || String(ts),
      providerMessageId: pid,
      messageId: mid,
      event: ev,
      ts,
      recipient: rcpt,
      envelopeFrom: null,
      envelopeTo: rcpt,
      tags: it.category ? (Array.isArray(it.category) ? it.category : [it.category]) : [],
      campaignId: it.marketing_campaign_id || undefined,
      meta: {
        ip: it.ip || undefined,
        userAgent: it.useragent || undefined,
        url: it.url || undefined,
        raw: it,
        bounce: ev === "bounce" ? { type: it.type === "blocked" ? "soft" : "hard", code: it.reason, reason: it.reason } : undefined,
        smtp: it.smtp_id ? { dsn: it.reason, stage: it.event } : undefined
      }
    });
  }
  return out;
};

function normalizeEvent(s) {
  s = String(s || "").toLowerCase();
  if (s === "processed" || s === "accepted") return "accepted";
  if (s === "deferred") return "deferred";
  if (s === "delivered") return "delivered";
  if (s === "open") return "open";
  if (s === "click") return "click";
  if (s === "bounce") return "bounce";
  if (s === "dropped") return "dropped";
  if (s === "spamreport") return "complaint";
  if (s === "unsubscribe") return "unsubscribe";
  if (s === "blocked") return "deferred";
  return "failed";
}


