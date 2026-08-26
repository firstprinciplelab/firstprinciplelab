"use strict";

/**
 * SES v2 event destinations commonly deliver via SNS. Here we assume a JSON object already delivered to our endpoint.
 * Minimal mapping for: Send, Delivery, Bounce, Complaint, Open, Click.
 */

module.exports = function map(payload) {
  const rec = Array.isArray(payload && payload.Records) ? payload.Records : [payload];
  const out = [];
  for (const it of rec) {
    const evt = it && (it.Ses || it.ses) || it;
    const mail = evt && (evt.mail || evt.Mail) || {};
    const msgId = mail.messageId || mail.messageID || it.messageId || null;
    const commonTs = Date.parse(mail.timestamp || evt.timestamp || it.timestamp || Date.now()) || Date.now();
    const recipients = Array.isArray(mail.destination) ? mail.destination : [mail.destination].filter(Boolean);
    const e = evt.eventType || evt.event || it.eventType;

    const normalized = normalize(e);
    if (normalized === "open" || normalized === "click") {
      for (const rcpt of recipients.length ? recipients : [null]) {
        out.push({
          id: msgId,
          providerMessageId: msgId,
          messageId: msgId,
          event: normalized,
          ts: commonTs,
          recipient: rcpt,
          envelopeFrom: mail.source || undefined,
          envelopeTo: rcpt,
          meta: { url: evt.click && evt.click.link || undefined, ip: evt.open && evt.open.ipAddress || undefined, raw: evt }
        });
      }
    } else if (normalized === "delivered") {
      for (const rcpt of recipients) {
        out.push({
          id: msgId,
          providerMessageId: msgId,
          messageId: msgId,
          event: "delivered",
          ts: Date.parse(evt.delivery && evt.delivery.timestamp || commonTs) || commonTs,
          recipient: rcpt,
          envelopeFrom: mail.source || undefined,
          envelopeTo: rcpt,
          meta: { smtp: { dsn: evt.delivery && evt.delivery.smtpResponse, stage: "delivery" }, raw: evt }
        });
      }
    } else if (normalized === "bounce") {
      const b = evt.bounce || {};
      for (const br of Array.isArray(b.bouncedRecipients) ? b.bouncedRecipients : recipients.map((r)=>({ emailAddress:r }))) {
        out.push({
          id: msgId,
          providerMessageId: msgId,
          messageId: msgId,
          event: "bounce",
          ts: Date.parse(b.timestamp || commonTs) || commonTs,
          recipient: br.emailAddress || br.recipient || null,
          envelopeFrom: mail.source || undefined,
          envelopeTo: br.emailAddress || undefined,
          meta: {
            bounce: { type: (b.bounceType || "Permanent").toLowerCase().startsWith("p") ? "hard" : "soft", code: br.diagnosticCode, reason: b.bounceSubType || undefined },
            smtp: { dsn: br.diagnosticCode, stage: "bounce" },
            raw: evt
          }
        });
      }
    } else if (normalized === "complaint") {
      const c = evt.complaint || {};
      for (const r of recipients) {
        out.push({
          id: msgId,
          providerMessageId: msgId,
          messageId: msgId,
          event: "complaint",
          ts: Date.parse(c.timestamp || commonTs) || commonTs,
          recipient: r,
          envelopeFrom: mail.source || undefined,
          envelopeTo: r,
          meta: { raw: evt }
        });
      }
    } else if (normalized === "accepted" || normalized === "queued" || normalized === "sent") {
      for (const r of recipients) {
        out.push({ id: msgId, providerMessageId: msgId, messageId: msgId, event: normalized, ts: commonTs, recipient: r, envelopeFrom: mail.source, envelopeTo: r, meta: { raw: evt } });
      }
    }
  }
  return out;
};

function normalize(s) {
  s = String(s || "").toLowerCase();
  if (s === "send") return "accepted";
  if (s === "delivery") return "delivered";
  if (s === "open") return "open";
  if (s === "click") return "click";
  if (s === "complaint") return "complaint";
  if (s === "bounce") return "bounce";
  return s;
}


