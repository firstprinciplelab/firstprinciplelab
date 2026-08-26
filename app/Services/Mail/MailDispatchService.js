// app/Services/Mail/MailDispatchService.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import crypto from 'node:crypto';
import { User } from '#models/User.js';
import MailThread from '#models/MailThread.js';
import MailMessage from '#models/MailMessage.js';
import MailMailboxItem from '#models/MailMailboxItem.js';
import MailAttachment from '#models/MailAttachment.js';
import MailAlias from '#models/MailAlias.js';
import {
  arr,
  clean,
  currentUserId,
  formatAddress,
  httpError,
  idOf,
  idempotencyKey,
  lower,
  normalizeEmail,
  normalizeSubject,
  number,
  objectId,
  parseAddressList,
  randomToken,
  sanitizeHtml,
  snippetFrom,
  value,
} from './MailSupport.js';

function plain(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function parseDate(input) {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

function messageHeaderId(domain = 'mamaafricavip.com') {
  const safeDomain = clean(domain, 250).replace(/^@/, '') || 'mamaafricavip.com';
  return `<${Date.now()}.${crypto.randomBytes(12).toString('hex')}@${safeDomain}>`;
}

function uniqueAddresses(groups = []) {
  const seen = new Set();
  const result = [];
  for (const group of groups) {
    for (const item of arr(group)) {
      const address = normalizeEmail(item?.address || item?.email || item);
      if (!address || seen.has(address)) continue;
      seen.add(address);
      result.push(address);
    }
  }
  return result;
}

export default class MailDispatchService {
  constructor({
    mail = null,
    storage = null,
    mailbox = null,
    uploads = null,
    realtime = null,
    activity = null,
    logger = console,
  } = {}) {
    this.mail = mail;
    this.storage = storage;
    this.mailbox = mailbox;
    this.uploads = uploads;
    this.realtime = realtime;
    this.activity = activity;
    this.logger = logger || console;
    this.internalDelivery = lower(process.env.MAIL_INTERNAL_DELIVERY || 'app');
    this.defaultProvider = clean(process.env.MAIL_PROVIDER || process.env.MAIL_DEFAULT_PROVIDER || 'mailgun', 80);
    this.defaultFrom = normalizeEmail(process.env.MAIL_FROM_ADDRESS || process.env.AUTH_MAIL_FROM || '');
    this.defaultFromName = clean(process.env.MAIL_FROM_NAME || process.env.APP_NAME || 'Mama Africa VIP', 180);
    this.sendAsUser = process.env.MAIL_SEND_AS_USER === 'true';
  }

  actorAddress(actor) {
    const email = normalizeEmail(value(actor, 'email', ''));
    const name = clean(value(actor, 'name', value(actor, 'fullName', '')), 180);
    if (!email) throw httpError(422, 'Your account does not have a valid email address.', 'MAIL_SENDER_EMAIL_INVALID');
    return { address: email, name, user_id: idOf(actor) };
  }

  async resolveRecipients(groups = {}) {
    const all = uniqueAddresses([groups.to, groups.cc, groups.bcc]);
    const users = all.length ? await User.query().whereIn('email', all).where('status', 'active').get() : [];
    const aliases = all.length ? await MailAlias.query().whereIn('address', all).where('active', true).get() : [];
    const userMap = new Map();

    for (const user of users) userMap.set(normalizeEmail(value(user, 'email', '')), user);
    for (const alias of aliases) {
      const address = normalizeEmail(value(alias, 'address', ''));
      if (userMap.has(address)) continue;
      const user = await User.find(value(alias, 'user_id', '')).catch(() => null);
      if (user && value(user, 'status', 'active') === 'active') userMap.set(address, user);
    }

    const split = (items) => {
      const internal = [];
      const external = [];
      for (const item of items) {
        const user = userMap.get(item.address) || null;
        if (user && this.internalDelivery === 'app') internal.push({ ...item, user_id: idOf(user), user });
        else external.push(item);
      }
      return { internal, external };
    };

    return {
      to: split(groups.to || []),
      cc: split(groups.cc || []),
      bcc: split(groups.bcc || []),
      userMap,
    };
  }

  parsePayload(payload = {}) {
    const to = parseAddressList(payload.to || payload.recipients);
    const cc = parseAddressList(payload.cc);
    const bcc = parseAddressList(payload.bcc);
    const subject = clean(payload.subject, 500);
    const html = sanitizeHtml(payload.html || payload.body_html || payload.body || '');
    const text = clean(payload.text || payload.body_text || '', 2_000_000) || snippetFrom({ html }, 2_000_000);
    const scheduledAt = parseDate(payload.scheduled_at || payload.schedule_at || payload.scheduleAt);
    const draftToken = clean(payload.draft_token || payload.draftToken, 200) || randomToken('mail_draft_');

    return {
      to,
      cc,
      bcc,
      subject,
      html,
      text,
      scheduledAt,
      draftToken,
      threadId: clean(payload.thread_id || payload.threadId, 100),
      messageId: clean(payload.message_id || payload.messageId || payload.id, 100),
      inReplyTo: clean(payload.in_reply_to || payload.inReplyTo, 1000),
      references: arr(payload.references).map((item) => clean(item, 1000)).filter(Boolean),
      priority: ['high', 'low'].includes(lower(payload.priority)) ? lower(payload.priority) : 'normal',
      provider: clean(payload.provider || this.defaultProvider, 80),
      clientRequestId: clean(payload.client_request_id || payload.clientRequestId, 200),
      replyTo: normalizeEmail(payload.reply_to || payload.replyTo),
    };
  }

  validateCompose(data, { requireRecipients = true } = {}) {
    if (requireRecipients && data.to.length + data.cc.length + data.bcc.length === 0) {
      throw httpError(422, 'At least one recipient is required.', 'MAIL_RECIPIENT_REQUIRED');
    }
    if (!data.subject && !data.text && !data.html) {
      throw httpError(422, 'Add a subject or message body.', 'MAIL_CONTENT_REQUIRED');
    }
    if (data.scheduledAt && data.scheduledAt.getTime() < Date.now() + 30_000) {
      data.scheduledAt = null;
    }
  }

  async findThread(data, actor, recipients) {
    if (data.threadId && objectId(data.threadId)) {
      const thread = await MailThread.find(data.threadId);
      if (thread) return thread;
    }

    const participants = uniqueAddresses([[this.actorAddress(actor)], data.to, data.cc, data.bcc]);
    return MailThread.create({
      subject: data.subject,
      normalized_subject: normalizeSubject(data.subject),
      participant_addresses: participants,
      participant_user_ids: [...new Set([
        idOf(actor),
        ...Array.from(recipients.userMap.values()).map(idOf),
      ].filter(Boolean))],
      last_message_at: null,
      message_count: 0,
      snippet: snippetFrom(data),
      created_by: idOf(actor),
      active: true,
    });
  }

  async ensureMailboxItem({ userId, message, folder, unread, threadId = null }) {
    const uid = clean(userId, 100);
    let item = await MailMailboxItem.forUser(uid).where('message_id', value(message, '_id', null)).first();
    if (item) {
      item
        .set('folder', folder)
        .set('unread', unread)
        .set('thread_id', threadId || value(message, 'thread_id', null));
      await item.save();
      return item;
    }
    return MailMailboxItem.create({
      user_id: uid,
      message_id: value(message, '_id', null),
      thread_id: threadId || value(message, 'thread_id', null),
      folder,
      unread,
      starred: false,
      important: false,
      muted: false,
      labels: [],
    });
  }

  async saveDraft({ actor, payload = {}, req = null }) {
    if (!actor) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const data = this.parsePayload(payload);
    this.validateCompose(data, { requireRecipients: false });
    const sender = this.actorAddress(actor);
    const recipients = await this.resolveRecipients(data);
    let message = data.messageId ? await MailMessage.find(data.messageId) : null;
    const wasExisting = !!message;

    if (message && clean(value(message, 'created_by', '')) !== idOf(actor)) {
      throw httpError(404, 'Draft not found.', 'MAIL_DRAFT_NOT_FOUND');
    }
    if (message && !['draft', 'scheduled', 'failed', 'cancelled'].includes(value(message, 'status', 'draft'))) {
      throw httpError(409, 'Only drafts, scheduled messages, and failed messages may be edited.', 'MAIL_DRAFT_IMMUTABLE');
    }

    let thread = message
      ? await MailThread.find(value(message, 'thread_id', null)).catch(() => null)
      : null;
    if (!thread) thread = await this.findThread(data, actor, recipients);

    const values = {
      thread_id: value(thread, '_id', null),
      direction: 'outbound',
      status: 'draft',
      provider: data.provider,
      idempotency_key: data.clientRequestId || value(message, 'idempotency_key', '') || randomToken('mail_'),
      message_id_header: value(message, 'message_id_header', '') || messageHeaderId(process.env.MAIL_MESSAGE_ID_DOMAIN || 'mamaafricavip.com'),
      in_reply_to: data.inReplyTo,
      references: data.references,
      from: sender,
      to: data.to,
      cc: data.cc,
      bcc: data.bcc,
      reply_to: data.replyTo ? { address: data.replyTo, name: '', user_id: '' } : null,
      subject: data.subject,
      text: data.text,
      html: data.html,
      snippet: snippetFrom(data),
      headers: {},
      metadata: { draft_token: data.draftToken, priority: data.priority },
      scheduled_at: null,
      created_by: idOf(actor),
      updated_by: idOf(actor),
    };

    const before = plain(message);
    if (message) {
      for (const [key, item] of Object.entries(values)) message.set(key, item);
      await message.save();
    } else {
      message = await MailMessage.create(values);
    }

    const attachments = await this.uploads.attachDraftFiles({
      draftToken: data.draftToken,
      userId: idOf(actor),
      messageId: value(message, '_id', null),
    });
    const allAttachments = await MailAttachment.forMessage(value(message, '_id', null)).get();
    message
      .set('attachment_count', allAttachments.length)
      .set('has_attachments', allAttachments.length > 0)
      .set('size_bytes', data.text.length + data.html.length + allAttachments.reduce((sum, item) => sum + number(value(item, 'size', 0), 0), 0));
    await message.save();

    const mailboxItem = await this.ensureMailboxItem({ userId: idOf(actor), message, folder: 'drafts', unread: false, threadId: value(thread, '_id', null) });
    thread
      .set('subject', data.subject)
      .set('snippet', snippetFrom(data))
      .set('participant_addresses', uniqueAddresses([[sender], data.to, data.cc, data.bcc]));
    await thread.save();

    await this.activity?.log?.({ req, action: wasExisting ? 'draft.saved' : 'draft.created', message, thread, mailboxItem, before, after: plain(message), details: { attachment_count: allAttachments.length } });
    await this.realtime?.emit?.('mail:draft:saved', { message_id: idOf(message), folder: 'drafts' }, [idOf(actor)]);

    return { message, thread, mailboxItem, attachments: allAttachments.length ? allAttachments : attachments, draftToken: data.draftToken };
  }

  async send({ actor, payload = {}, req = null }) {
    if (!actor) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const data = this.parsePayload(payload);
    this.validateCompose(data, { requireRecipients: true });
    const sender = this.actorAddress(actor);
    const recipients = await this.resolveRecipients(data);
    let message = data.messageId ? await MailMessage.find(data.messageId) : null;

    if (message && clean(value(message, 'created_by', '')) !== idOf(actor)) throw httpError(404, 'Draft not found.', 'MAIL_DRAFT_NOT_FOUND');
    if (message && !['draft', 'scheduled', 'failed', 'cancelled'].includes(value(message, 'status', 'draft'))) {
      throw httpError(409, 'This message has already been sent.', 'MAIL_ALREADY_SENT');
    }

    let thread = message
      ? await MailThread.find(value(message, 'thread_id', null)).catch(() => null)
      : null;
    if (!thread) thread = await this.findThread(data, actor, recipients);
    const scheduled = data.scheduledAt && data.scheduledAt.getTime() > Date.now() + 30_000;
    const key = data.clientRequestId || value(message, 'idempotency_key', '') || idempotencyKey([idOf(actor), data.draftToken, data.subject, Date.now()]);

    if (!message && key) {
      const duplicate = await MailMessage.query().where('idempotency_key', key).first();
      if (duplicate) return { message: duplicate, thread: await MailThread.find(value(duplicate, 'thread_id', null)), duplicate: true };
    }

    const values = {
      thread_id: value(thread, '_id', null),
      direction: 'outbound',
      status: scheduled ? 'scheduled' : 'queued',
      provider: data.provider,
      idempotency_key: key,
      message_id_header: value(message, 'message_id_header', '') || messageHeaderId(process.env.MAIL_MESSAGE_ID_DOMAIN || 'mamaafricavip.com'),
      in_reply_to: data.inReplyTo,
      references: data.references,
      from: sender,
      to: data.to,
      cc: data.cc,
      bcc: data.bcc,
      reply_to: { address: data.replyTo || sender.address, name: sender.name, user_id: sender.user_id },
      subject: data.subject,
      text: data.text,
      html: data.html,
      snippet: snippetFrom(data),
      headers: { 'X-Mama-Africa-Mail': '1' },
      metadata: { draft_token: data.draftToken, priority: data.priority },
      scheduled_at: scheduled ? data.scheduledAt : null,
      failure_reason: '',
      failed_at: null,
      created_by: idOf(actor),
      updated_by: idOf(actor),
    };

    const before = plain(message);
    if (message) {
      for (const [field, item] of Object.entries(values)) message.set(field, item);
      await message.save();
    } else message = await MailMessage.create(values);

    await this.uploads.attachDraftFiles({ draftToken: data.draftToken, userId: idOf(actor), messageId: value(message, '_id', null) });
    const attachments = await MailAttachment.forMessage(value(message, '_id', null)).get();
    message
      .set('attachment_count', attachments.length)
      .set('has_attachments', attachments.length > 0)
      .set('size_bytes', data.text.length + data.html.length + attachments.reduce((sum, item) => sum + number(value(item, 'size', 0), 0), 0));
    await message.save();

    const senderItem = await this.ensureMailboxItem({ userId: idOf(actor), message, folder: 'sent', unread: false, threadId: value(thread, '_id', null) });
    await this.activity?.log?.({ req, action: scheduled ? 'message.scheduled' : 'message.queued', message, thread, mailboxItem: senderItem, before, after: plain(message) });

    if (scheduled) {
      thread.set('last_message_id', value(message, '_id', null)).set('last_message_at', data.scheduledAt).set('snippet', snippetFrom(data));
      await thread.save();
      await this.realtime?.emit?.('mail:message:scheduled', { message_id: idOf(message), scheduled_at: data.scheduledAt.toISOString() }, [idOf(actor)]);
      return { message, thread, scheduled: true };
    }

    return this.dispatchStoredMessage(message, { actor, req, recipients, attachments });
  }

  async buildProviderMessage(message, external, attachments) {
    if (!this.mail) throw httpError(503, 'Mail service is unavailable.', 'MAIL_SERVICE_UNAVAILABLE');
    await this.mail.ready?.();
    const provider = clean(value(message, 'provider', '') || this.defaultProvider, 80);
    const canonicalFrom = value(message, 'from', {});
    const transportFrom = this.sendAsUser ? normalizeEmail(canonicalFrom.address) : this.defaultFrom;
    if (!transportFrom) throw httpError(500, 'MAIL_FROM_ADDRESS is not configured.', 'MAIL_FROM_MISSING');

    const senderName = this.sendAsUser
      ? clean(canonicalFrom.name, 180)
      : `${clean(canonicalFrom.name || this.defaultFromName, 150)} via ${this.defaultFromName}`.slice(0, 180);

    let builder = this.mail
      .using(provider)
      .from(transportFrom, senderName)
      .subject(value(message, 'subject', ''))
      .text(value(message, 'text', ''))
      .html(value(message, 'html', ''))
      .replyTo(value(value(message, 'reply_to', {}), 'address', normalizeEmail(canonicalFrom.address)))
      .idempotencyKey(value(message, 'idempotency_key', idOf(message)))
      .header('Message-ID', value(message, 'message_id_header', ''))
      .header('X-Mama-Africa-Mail-Message', idOf(message))
      .metadata({ app: 'mama-africa-vip', mail_message_id: idOf(message), thread_id: idOf(value(message, 'thread_id', '')) });

    const priority = value(value(message, 'metadata', {}), 'priority', 'normal');
    if (typeof builder.priority === 'function') builder = builder.priority(priority);
    if (value(message, 'in_reply_to', '')) builder = builder.header('In-Reply-To', value(message, 'in_reply_to', ''));
    if (arr(value(message, 'references', [])).length) builder = builder.header('References', arr(value(message, 'references', [])).join(' '));

    for (const item of external.to) builder = builder.to(item.address, { name: item.name || undefined });
    for (const item of external.cc) builder = builder.cc(item.address, { name: item.name || undefined });
    for (const item of external.bcc) builder = builder.bcc(item.address, { name: item.name || undefined });

    for (const attachment of attachments) {
      const stream = await this.uploads.read(attachment);
      builder = builder.attachStream(
        value(attachment, 'filename', 'attachment'),
        stream,
        value(attachment, 'mime_type', 'application/octet-stream'),
      );
    }

    return builder;
  }

  async deliverInternal(message, recipients, req = null) {
    const userIds = [];
    const allInternal = [
      ...recipients.to.internal,
      ...recipients.cc.internal,
      ...recipients.bcc.internal,
    ];
    const unique = new Map();
    for (const item of allInternal) if (item.user_id) unique.set(item.user_id, item);

    for (const [userId] of unique) {
      if (userId === clean(value(message, 'created_by', ''))) continue;
      await this.ensureMailboxItem({ userId, message, folder: 'inbox', unread: true, threadId: value(message, 'thread_id', null) });
      userIds.push(userId);
    }

    if (userIds.length) {
      await this.realtime?.emit?.('mail:message:received', {
        message_id: idOf(message),
        thread_id: idOf(value(message, 'thread_id', '')),
        subject: value(message, 'subject', ''),
      }, userIds);
    }
    return userIds;
  }

  async dispatchStoredMessage(message, context = {}) {
    if (!message) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');
    if (['sent', 'delivered', 'received'].includes(value(message, 'status', ''))) return { message, duplicate: true };

    const actor = context.actor || await User.find(value(message, 'created_by', '')).catch(() => null);
    if (!actor) throw httpError(422, 'Message sender is unavailable.', 'MAIL_SENDER_UNAVAILABLE');
    const recipients = context.recipients || await this.resolveRecipients({
      to: arr(value(message, 'to', [])),
      cc: arr(value(message, 'cc', [])),
      bcc: arr(value(message, 'bcc', [])),
    });
    const attachments = context.attachments || await MailAttachment.forMessage(value(message, '_id', null)).get();
    const external = {
      to: recipients.to.external,
      cc: recipients.cc.external,
      bcc: recipients.bcc.external,
    };
    const externalCount = external.to.length + external.cc.length + external.bcc.length;
    const now = new Date();

    message.set('status', 'sending').set('updated_by', idOf(actor));
    await message.save();

    try {
      let providerResult = null;
      if (externalCount > 0) {
        const builder = await this.buildProviderMessage(message, external, attachments);
        providerResult = await builder.send({ provider: value(message, 'provider', this.defaultProvider) });
        message
          .set('provider', providerResult?.provider || value(message, 'provider', this.defaultProvider))
          .set('provider_message_id', clean(providerResult?.id || providerResult?.messageId || providerResult?.message_id, 500));
      }

      const internalUsers = await this.deliverInternal(message, recipients, context.req);
      message
        .set('status', 'sent')
        .set('sent_at', now)
        .set('scheduled_at', null)
        .set('failure_reason', '')
        .set('failed_at', null);
      await message.save();

      const thread = await MailThread.find(value(message, 'thread_id', null)).catch(() => null);
      if (thread) {
        const count = await MailMessage.query().where('thread_id', value(message, 'thread_id', null)).count();
        thread
          .set('last_message_id', value(message, '_id', null))
          .set('last_message_at', now)
          .set('message_count', count)
          .set('snippet', value(message, 'snippet', ''))
          .set('subject', value(message, 'subject', ''));
        await thread.save();
      }

      await this.activity?.log?.({ req: context.req, action: 'message.sent', message, thread, details: { provider: providerResult?.provider || '', external_count: externalCount, internal_count: internalUsers.length } });
      await this.realtime?.emit?.('mail:message:sent', { message_id: idOf(message), status: 'sent' }, [idOf(actor)]);
      return { message, thread, providerResult, internalUsers, sent: true };
    } catch (error) {
      message
        .set('status', 'failed')
        .set('failed_at', new Date())
        .set('failure_reason', clean(error?.message || error, 2000));
      await message.save();
      await this.activity?.log?.({ req: context.req, action: 'message.failed', message, details: { code: error?.code || '', message: error?.message || String(error) } });
      await this.realtime?.emit?.('mail:message:failed', { message_id: idOf(message), status: 'failed', message: error?.message || 'Mail delivery failed.' }, [idOf(actor)]);
      throw error;
    }
  }

  async cancelScheduled(actor, messageId, req = null) {
    const message = await MailMessage.find(messageId);
    if (!message || clean(value(message, 'created_by', '')) !== idOf(actor)) throw httpError(404, 'Scheduled message not found.', 'MAIL_MESSAGE_NOT_FOUND');
    if (value(message, 'status', '') !== 'scheduled') throw httpError(409, 'Only scheduled messages may be cancelled.', 'MAIL_NOT_SCHEDULED');
    message.set('status', 'cancelled').set('scheduled_at', null).set('updated_by', idOf(actor));
    await message.save();
    const item = await MailMailboxItem.forUser(idOf(actor)).where('message_id', value(message, '_id', null)).first();
    if (item) { item.set('folder', 'drafts'); await item.save(); }
    await this.activity?.log?.({ req, action: 'message.schedule_cancelled', message, mailboxItem: item });
    await this.realtime?.emit?.('mail:message:schedule_cancelled', { message_id: idOf(message) }, [idOf(actor)]);
    return message;
  }

  async dispatchDue({ limit = 100 } = {}) {
    const due = await MailMessage.scheduled()
      .where('scheduled_at', '<=', new Date())
      .orderBy('scheduled_at', 'asc')
      .take(Math.max(1, Math.min(500, number(limit, 100))))
      .get();
    const results = [];
    for (const message of due) {
      try { results.push({ id: idOf(message), ok: true, result: await this.dispatchStoredMessage(message) }); }
      catch (error) { results.push({ id: idOf(message), ok: false, message: error?.message || String(error), code: error?.code || 'MAIL_DISPATCH_FAILED' }); }
      if ((results.length & 15) === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    return results;
  }
}
