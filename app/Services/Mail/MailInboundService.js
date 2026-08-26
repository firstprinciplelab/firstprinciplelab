// app/Services/Mail/MailInboundService.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import crypto from 'node:crypto';
import { User } from '#models/User.js';
import MailAlias from '#models/MailAlias.js';
import MailThread from '#models/MailThread.js';
import MailMessage from '#models/MailMessage.js';
import MailMailboxItem from '#models/MailMailboxItem.js';
import MailAttachment from '#models/MailAttachment.js';
import MailDeliveryEvent from '#models/MailDeliveryEvent.js';
import {
  arr,
  clean,
  httpError,
  idOf,
  idempotencyKey,
  lower,
  normalizeEmail,
  normalizeSubject,
  parseAddress,
  parseAddressList,
  safePayload,
  sanitizeHtml,
  snippetFrom,
  value,
} from './MailSupport.js';

function timingSafeHexEqual(left, right) {
  try {
    const a = Buffer.from(String(left || ''), 'hex');
    const b = Buffer.from(String(right || ''), 'hex');
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function parseReferences(valueToParse) {
  return [...new Set(String(valueToParse || '').match(/<[^>]+>/g) || [])];
}

function parseTimestamp(valueToParse) {
  const numeric = Number(valueToParse);
  if (Number.isFinite(numeric) && numeric > 0) return new Date(numeric > 1e12 ? numeric : numeric * 1000);
  const date = new Date(valueToParse || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export default class MailInboundService {
  constructor({ uploads = null, realtime = null, activity = null, logger = console } = {}) {
    this.uploads = uploads;
    this.realtime = realtime;
    this.activity = activity;
    this.logger = logger || console;
    this.signingKey = clean(process.env.MAILGUN_SIGNING_KEY || process.env.MG_SIGNING_KEY, 500);
    this.maxSkewSeconds = Math.max(60, Number(process.env.MAIL_WEBHOOK_MAX_SKEW_SECONDS || 900));
  }

  verifyMailgunSignature(signature = {}) {
    if (!this.signingKey) throw httpError(503, 'Mailgun webhook signing key is not configured.', 'MAILGUN_SIGNING_KEY_MISSING');
    const timestamp = clean(signature.timestamp, 40);
    const token = clean(signature.token, 500);
    const supplied = clean(signature.signature, 500);
    if (!timestamp || !token || !supplied) throw httpError(401, 'Mailgun signature is incomplete.', 'MAILGUN_SIGNATURE_INVALID');
    const expected = crypto.createHmac('sha256', this.signingKey).update(`${timestamp}${token}`).digest('hex');
    if (!timingSafeHexEqual(supplied, expected)) throw httpError(401, 'Mailgun signature verification failed.', 'MAILGUN_SIGNATURE_INVALID');
    const timestampSeconds = Number(timestamp);
    if (Number.isFinite(timestampSeconds) && Math.abs(Date.now() / 1000 - timestampSeconds) > this.maxSkewSeconds) {
      throw httpError(401, 'Mailgun webhook signature expired.', 'MAILGUN_SIGNATURE_EXPIRED');
    }
    return true;
  }

  async recipientUsers(addresses = []) {
    const emails = [...new Set(addresses.map((item) => normalizeEmail(item?.address || item)).filter(Boolean))];
    if (!emails.length) return [];
    const [users, aliases] = await Promise.all([
      User.query().whereIn('email', emails).where('status', 'active').get(),
      MailAlias.query().whereIn('address', emails).where('active', true).get(),
    ]);
    const map = new Map(users.map((user) => [normalizeEmail(value(user, 'email', '')), user]));
    for (const alias of aliases) {
      const email = normalizeEmail(value(alias, 'address', ''));
      if (map.has(email)) continue;
      const user = await User.find(value(alias, 'user_id', '')).catch(() => null);
      if (user && value(user, 'status', 'active') === 'active') map.set(email, user);
    }
    return [...new Map(Array.from(map.values()).map((user) => [idOf(user), user])).values()];
  }

  async findThread({ subject, inReplyTo, references, sender, recipients }) {
    const replyId = clean(inReplyTo, 1000) || parseReferences(references)[0] || '';
    if (replyId) {
      const parent = await MailMessage.byMessageIdHeader(replyId);
      if (parent) {
        const thread = await MailThread.find(value(parent, 'thread_id', null)).catch(() => null);
        if (thread) return thread;
      }
    }

    const normalized = normalizeSubject(subject);
    if (normalized) {
      const thread = await MailThread.active()
        .where('normalized_subject', normalized)
        .where('participant_addresses', sender.address)
        .latest('last_message_at')
        .first();
      if (thread) return thread;
    }

    return MailThread.create({
      subject,
      normalized_subject: normalized,
      participant_addresses: [...new Set([sender.address, ...recipients.map((item) => item.address)].filter(Boolean))],
      participant_user_ids: [],
      last_message_at: new Date(),
      message_count: 0,
      snippet: '',
      created_by: '',
      active: true,
      metadata: { source: 'mailgun-inbound' },
    });
  }

  async receive(req) {
    if (!this.uploads) throw httpError(503, 'Mail attachment service is unavailable.', 'MAIL_UPLOAD_SERVICE_UNAVAILABLE');
    const { fields, files } = await this.uploads.parseRequest(req);
    this.verifyMailgunSignature({ timestamp: fields.timestamp, token: fields.token, signature: fields.signature });

    const sender = parseAddress(fields.sender || fields.From || fields.from);
    if (!sender) throw httpError(422, 'Inbound sender address is invalid.', 'MAIL_INBOUND_SENDER_INVALID');

    const envelopeRecipient = fields.recipient || fields['incoming-recipient'] || fields.To || fields.to || '';
    const to = parseAddressList(envelopeRecipient);
    const cc = parseAddressList(fields.Cc || fields.cc || '');
    const recipientUsers = await this.recipientUsers([...to, ...cc]);
    if (!recipientUsers.length) {
      return { accepted: false, reason: 'No local mailbox matches the inbound recipient.', recipients: [] };
    }

    const subject = clean(fields.subject || fields.Subject, 500);
    const text = clean(fields['body-plain'] || fields.text || '', 2_000_000);
    const html = sanitizeHtml(fields['body-html'] || fields.html || '');
    const messageIdHeader = clean(fields['Message-Id'] || fields['message-id'] || fields['Message-ID'], 1000)
      || `<inbound.${Date.now()}.${crypto.randomBytes(8).toString('hex')}@${process.env.MAIL_MESSAGE_ID_DOMAIN || 'mamaafricavip.com'}>`;
    const inReplyTo = clean(fields['In-Reply-To'] || fields['in-reply-to'], 1000);
    const references = parseReferences(fields.References || fields.references);
    const receivedAt = parseTimestamp(fields.Date || fields.date || Date.now());
    const thread = await this.findThread({ subject, inReplyTo, references, sender, recipients: [...to, ...cc] });

    let message = await MailMessage.byMessageIdHeader(messageIdHeader);
    if (message) return { accepted: true, duplicate: true, message, recipients: recipientUsers.map(idOf) };

    message = await MailMessage.create({
      thread_id: value(thread, '_id', null),
      direction: 'inbound',
      status: 'received',
      provider: 'mailgun',
      provider_message_id: clean(fields['X-Mailgun-Sid'] || fields['x-mailgun-sid'], 500),
      idempotency_key: idempotencyKey(['mailgun-inbound', messageIdHeader]),
      message_id_header: messageIdHeader,
      in_reply_to: inReplyTo,
      references,
      from: sender,
      to,
      cc,
      bcc: [],
      reply_to: sender,
      subject,
      text,
      html,
      snippet: snippetFrom({ text, html }),
      headers: safePayload({
        'Message-Id': messageIdHeader,
        'In-Reply-To': inReplyTo,
        References: references,
        'X-Mailgun-Sid': fields['X-Mailgun-Sid'] || fields['x-mailgun-sid'] || '',
      }),
      metadata: { source: 'mailgun-inbound', spam_score: fields['X-Mailgun-Sscore'] || '' },
      received_at: receivedAt,
      created_by: '',
      updated_by: '',
    });

    let attachments = [];
    if (files.length) {
      const stored = await this.uploads.storeFiles({ req, draftToken: `inbound_${idOf(message)}`, messageId: value(message, '_id', null), source: 'inbound', files });
      attachments = stored.attachments;
      message
        .set('attachment_count', attachments.length)
        .set('has_attachments', attachments.length > 0)
        .set('size_bytes', text.length + html.length + attachments.reduce((sum, item) => sum + Number(value(item, 'size', 0) || 0), 0));
      await message.save();
    }

    const userIds = [];
    for (const user of recipientUsers) {
      const uid = idOf(user);
      userIds.push(uid);
      await MailMailboxItem.create({
        user_id: uid,
        message_id: value(message, '_id', null),
        thread_id: value(thread, '_id', null),
        folder: 'inbox',
        unread: true,
        starred: false,
        important: false,
        muted: false,
        labels: [],
      }).catch(async () => MailMailboxItem.forUser(uid).where('message_id', value(message, '_id', null)).first());
    }

    const count = await MailMessage.query().where('thread_id', value(thread, '_id', null)).count();
    thread
      .set('last_message_id', value(message, '_id', null))
      .set('last_message_at', receivedAt)
      .set('message_count', count)
      .set('snippet', value(message, 'snippet', ''))
      .set('participant_addresses', [...new Set([sender.address, ...to.map((item) => item.address), ...cc.map((item) => item.address)].filter(Boolean))]);
    await thread.save();

    await this.activity?.log?.({ req, action: 'message.received', message, thread, details: { recipient_user_ids: userIds, attachment_count: attachments.length } });
    await this.realtime?.emit?.('mail:message:received', { message_id: idOf(message), thread_id: idOf(thread), subject }, userIds);
    return { accepted: true, message, thread, recipients: userIds, attachments };
  }

  normalizeEvent(body = {}) {
    const data = body['event-data'] || body.event_data || body;
    const signature = body.signature || data.signature || {};
    const eventType = lower(data.event || body.event, 80);
    const providerMessageId = clean(
      data.id
      || value(data, 'message.headers.message-id', '')
      || data?.message?.headers?.['message-id']
      || data?.message?.headers?.message_id
      || body['Message-Id'],
      500,
    );
    const recipient = normalizeEmail(data.recipient || data?.envelope?.targets?.[0] || body.recipient);
    const occurredAt = parseTimestamp(data.timestamp || body.timestamp || Date.now());
    const eventKey = clean(data.id || idempotencyKey(['mailgun-event', eventType, providerMessageId, recipient, occurredAt.toISOString()]), 200);
    return { data, signature, eventType, providerMessageId, recipient, occurredAt, eventKey };
  }

  async recordDeliveryEvent(body = {}, req = null) {
    const normalized = this.normalizeEvent(body);
    this.verifyMailgunSignature(normalized.signature);
    if (!normalized.eventType) throw httpError(422, 'Mailgun event type is missing.', 'MAILGUN_EVENT_INVALID');

    const existing = await MailDeliveryEvent.query().where('event_key', normalized.eventKey).first();
    if (existing) return { event: existing, duplicate: true };

    let message = null;
    if (normalized.providerMessageId) {
      message = await MailMessage.byProviderId(normalized.providerMessageId)
        || await MailMessage.byMessageIdHeader(normalized.providerMessageId);
    }

    let severity = 'info';
    if (['failed', 'rejected', 'complained', 'unsubscribed'].includes(normalized.eventType)) severity = 'error';
    else if (['bounced', 'temporary_fail'].includes(normalized.eventType)) severity = 'warning';

    const event = await MailDeliveryEvent.create({
      event_key: normalized.eventKey,
      message_id: message ? value(message, '_id', null) : null,
      provider: 'mailgun',
      provider_message_id: normalized.providerMessageId,
      event_type: normalized.eventType,
      recipient: normalized.recipient,
      severity,
      occurred_at: normalized.occurredAt,
      payload: safePayload(normalized.data),
    });

    if (message) {
      if (['delivered', 'opened', 'clicked'].includes(normalized.eventType)) {
        message.set('status', 'delivered').set('delivered_at', normalized.occurredAt);
      } else if (['failed', 'rejected', 'bounced', 'complained'].includes(normalized.eventType)) {
        message
          .set('status', normalized.eventType === 'bounced' ? 'bounced' : 'failed')
          .set('failed_at', normalized.occurredAt)
          .set('failure_reason', clean(normalized.data?.reason || normalized.data?.['delivery-status']?.message || normalized.eventType, 2000));
      } else if (normalized.eventType === 'accepted' && !value(message, 'sent_at', null)) {
        message.set('status', 'sent').set('sent_at', normalized.occurredAt);
      }
      await message.save();
      const senderId = clean(value(message, 'created_by', ''));
      if (senderId) await this.realtime?.emit?.('mail:delivery:event', { message_id: idOf(message), event: normalized.eventType, recipient: normalized.recipient }, [senderId]);
      await this.activity?.log?.({ req, actorId: '', action: `delivery.${normalized.eventType}`, message, details: { recipient: normalized.recipient, provider: 'mailgun' } });
    }

    return { event, message, duplicate: false };
  }
}
