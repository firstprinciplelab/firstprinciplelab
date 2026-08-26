"use strict";

/**
 * Custom adapter — expects either a single object or an array of {event,recipient,messageId,providerMessageId,ts,tags,campaignId,meta}
 */
module.exports = function map(payload) {
  const arr = Array.isArray(payload) ? payload : [payload];
  return arr.filter(Boolean).map((e) => ({
    id: e.id || e.messageId || e.providerMessageId || String(Date.now()),
    providerMessageId: e.providerMessageId || null,
    messageId: e.messageId || null,
    event: e.event,
    ts: Number.isFinite(e.ts) ? (e.ts | 0) : Date.now(),
    recipient: e.recipient || null,
    envelopeFrom: e.envelopeFrom || null,
    envelopeTo: e.envelopeTo || e.recipient || null,
    campaignId: e.campaignId,
    tags: Array.isArray(e.tags) ? e.tags.slice(0) : [],
    meta: e.meta || {}
  }));
};


