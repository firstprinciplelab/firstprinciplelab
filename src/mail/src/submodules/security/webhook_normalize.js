'use strict';

// Normalized event shape:
// {
//   provider: 'mailgun'|'sendgrid',
//   type: 'delivered'|'opened'|'clicked'|'bounced'|'complained'|'dropped'|'deferred'|'processed'|'unsubscribed'|'spamreport',
//   ts: number, ts_iso: string,
//   recipient: string,
//   messageId: string,
//   providerId?: string,
//   smtp?: { response?: string, status?: string, reason?: string, attempt?: number },
//   url?: string, ip?: string, userAgent?: string,
//   campaign?: string, tags?: string[],
//   raw?: any
// }

function iso(ts) { return new Date((+ts || 0) * 1000).toISOString(); }

// -------- Mailgun --------
function normalizeMailgun(body) {
  // Accept both {signature, 'event-data': {...}} and bare event objects
  const data = body && (body['event-data'] || body['event_data'] || (body.event ? body : null));
  if (!data) return [];

  const typeMap = {
    delivered: 'delivered',
    opened: 'opened',
    clicked: 'clicked',
    complained: 'complained',
    unsubscribed: 'unsubscribed',
    failed: (data.severity === 'temporary') ? 'deferred' : 'bounced',
    rejected: 'dropped'
  };

  const type = typeMap[data.event] || data.event || 'processed';
  const msgId = (data.message && data.message.headers && (data.message.headers['message-id'] || data.message.headers['Message-Id'])) || data['Message-Id'] || '';
  const recip = data.recipient || (data.envelope && data.envelope.targets) || '';
  const ts = data.timestamp || (data['event-timestamp']) || Math.floor(Date.now()/1000);
  const tags = Array.isArray(data.tags) ? data.tags : [];

  const smtp = {};
  if (data['delivery-status']) {
    smtp.response = data['delivery-status'].message || data['delivery-status'].description;
    smtp.status = data['delivery-status'].code ? String(data['delivery-status'].code) : undefined;
  }
  if (data.reason) smtp.reason = data.reason;

  const out = {
    provider: 'mailgun',
    type,
    ts: +ts,
    ts_iso: iso(ts),
    recipient: recip,
    messageId: msgId,
    providerId: data.id || '',
    smtp: (Object.keys(smtp).length ? smtp : undefined),
    url: data.url || undefined,
    ip: (data['client-info'] && data['client-info'].ip) || data.ip || undefined,
    userAgent: (data['client-info'] && data['client-info']['user-agent']) || data['user-agent'] || undefined,
    campaign: (data.campaigns && data.campaigns[0]) || undefined,
    tags,
    raw: data
  };
  return [out];
}

// -------- SendGrid --------
function normalizeSendGrid(eventsArray) {
  const typeMap = {
    delivered: 'delivered',
    open: 'opened',
    click: 'clicked',
    bounce: 'bounced',
    spamreport: 'spamreport',
    unsubscribe: 'unsubscribed',
    deferred: 'deferred',
    processed: 'processed',
    dropped: 'dropped'
  };
  const out = [];
  for (const e of (Array.isArray(eventsArray) ? eventsArray : [])) {
    const type = typeMap[e.event] || e.event || 'processed';
    const ts = e.timestamp || Math.floor(Date.now()/1000);
    // sg_message_id sometimes like 'abc123..filter...'; take before first '.'
    const sgId = (e.sg_message_id || '').split('.')[0] || e.sg_message_id || '';
    const msgId = e['message-id'] || e.message_id || sgId;
    out.push({
      provider: 'sendgrid',
      type,
      ts: +ts,
      ts_iso: iso(ts),
      recipient: e.email || e.to || '',
      messageId: msgId,
      providerId: sgId,
      smtp: (e.smtp_id || e.response || e.reason) ? {
        response: e.response,
        status: e.smtp_id,
        reason: e.reason
      } : undefined,
      url: e.url || undefined,
      ip: e.ip || undefined,
      userAgent: e.useragent || undefined,
      campaign: e.marketing_campaign_id || undefined,
      tags: Array.isArray(e.category) ? e.category : (e.category ? [e.category] : []),
      raw: e
    });
  }
  return out;
}

module.exports = { normalizeMailgun, normalizeSendGrid };


