// app/Services/Mail/MailboxService.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import { User } from '#models/User.js';
import MailThread from '#models/MailThread.js';
import MailMessage from '#models/MailMessage.js';
import MailMailboxItem from '#models/MailMailboxItem.js';
import MailAttachment from '#models/MailAttachment.js';
import MailLabel from '#models/MailLabel.js';
import MailAlias from '#models/MailAlias.js';
import MailDeliveryEvent from '#models/MailDeliveryEvent.js';
import MailActivityLog from '#models/MailActivityLog.js';
import {
  arr,
  bool,
  clean,
  currentUserId,
  formatAddress,
  httpError,
  idOf,
  isAdmin,
  lower,
  normalizeEmail,
  number,
  objectId,
  publicUser,
  value,
} from './MailSupport.js';
import MailUploadService from './MailUploadService.js';

const FOLDERS = new Set(['inbox', 'sent', 'drafts', 'archive', 'spam', 'trash']);
const DEFAULT_LABELS = Object.freeze([
  { name: 'Personal', slug: 'personal', color: 'success', order: 10 },
  { name: 'Work', slug: 'work', color: 'primary', order: 20 },
  { name: 'Important', slug: 'important', color: 'warning', order: 30 },
  { name: 'Private', slug: 'private', color: 'danger', order: 40 },
]);

function plain(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function dateValue(valueToFormat) {
  const date = valueToFormat ? new Date(valueToFormat) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

function addressDto(item) {
  if (!item) return null;
  return {
    address: normalizeEmail(item.address || item.email),
    name: clean(item.name || item.display_name, 180),
    user_id: clean(item.user_id || item.userId, 100),
  };
}

function folderFromQuery(input) {
  const folder = lower(input || 'inbox');
  if (folder === 'starred') return 'starred';
  return FOLDERS.has(folder) ? folder : 'inbox';
}

function labelSlug(label) {
  return MailLabel.slugify(label);
}

export default class MailboxService {
  constructor({
    mail = null,
    storage = null,
    events = null,
    ws = null,
    cache = null,
    logger = console,
    realtime = null,
    activity = null,
    uploads = null,
  } = {}) {
    this.mail = mail;
    this.storage = storage;
    this.events = events;
    this.ws = ws;
    this.cache = cache;
    this.logger = logger || console;
    this.realtime = realtime;
    this.activity = activity;
    this.uploads = uploads || new MailUploadService({ storage, logger });
    this.perPage = Math.max(10, Math.min(100, Number(process.env.MAIL_CENTER_PER_PAGE || 30)));
  }

  async ensureMailbox(user) {
    if (!user) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const uid = idOf(user);
    const email = normalizeEmail(value(user, 'email', ''));
    const name = clean(value(user, 'name', value(user, 'fullName', '')), 180);

    if (email) {
      const alias = await MailAlias.byAddress(email);
      if (!alias) {
        await MailAlias.create({
          user_id: uid,
          address: email,
          display_name: name,
          primary: true,
          active: true,
          verified_at: value(user, 'email_verified_at', null),
        });
      } else if (value(alias, 'user_id', '') !== uid) {
        this.logger?.warn?.(`[MailboxService] Alias ${email} belongs to a different user.`);
      }
    }

    const existing = await MailLabel.forUser(uid).get();
    const slugs = new Set(existing.map((label) => lower(value(label, 'slug', ''))));
    for (const definition of DEFAULT_LABELS) {
      if (slugs.has(definition.slug)) continue;
      await MailLabel.create({ user_id: uid, ...definition, system: true, active: true });
    }
  }

  async counts(userId) {
    const uid = clean(userId, 100);
    const countFolder = (folder) => MailMailboxItem.inFolder(uid, folder).count();
    const [inbox, sent, drafts, archive, spam, trash, starred, unread] = await Promise.all([
      countFolder('inbox'),
      countFolder('sent'),
      countFolder('drafts'),
      countFolder('archive'),
      countFolder('spam'),
      countFolder('trash'),
      MailMailboxItem.forUser(uid).where('starred', true).where('folder', '!=', 'trash').count(),
      MailMailboxItem.unreadFor(uid).count(),
    ]);
    return { inbox, sent, drafts, archive, spam, trash, starred, unread };
  }

  async bootstrap(user, options = {}) {
    await this.ensureMailbox(user);
    const uid = idOf(user);
    const [counts, labels, aliases] = await Promise.all([
      this.counts(uid),
      MailLabel.forUser(uid).orderBy('order', 'asc').orderBy('name', 'asc').get(),
      MailAlias.forUser(uid).orderBy('primary', 'desc').get(),
    ]);

    let health = null;
    try { health = this.mail?.health?.() || null; } catch {}

    return {
      user: publicUser(user),
      counts,
      labels: labels.map((label) => ({
        id: idOf(label),
        name: value(label, 'name', ''),
        slug: value(label, 'slug', ''),
        color: value(label, 'color', 'primary'),
        system: value(label, 'system', false) === true,
      })),
      aliases: aliases.map((alias) => ({
        id: idOf(alias),
        address: value(alias, 'address', ''),
        display_name: value(alias, 'display_name', ''),
        primary: value(alias, 'primary', false) === true,
        verified: !!value(alias, 'verified_at', null),
      })),
      provider: health ? {
        status: health.status,
        ready: health.ready,
        default: health.default,
        sandbox: health.sandbox,
      } : null,
      config: {
        per_page: this.perPage,
        max_attachment_bytes: this.uploads.maxFileBytes,
        max_attachments: this.uploads.maxFiles,
        realtime: process.env.MAIL_REALTIME !== 'false',
        poll_ms: Math.max(15_000, Number(process.env.MAIL_POLL_MS || 60_000)),
      },
      ...options,
    };
  }

  async searchMessageIds(query) {
    const q = clean(query, 200);
    if (!q) return null;
    const rows = await MailMessage.query()
      .whereAny(['subject', 'snippet', 'text'], 'like', `%${q}%`)
      .select('_id')
      .take(1000)
      .get();
    return rows.map((row) => value(row, '_id', null)).filter(Boolean);
  }

  async list(user, options = {}) {
    const uid = idOf(user);
    if (!uid) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const folder = folderFromQuery(options.folder);
    const page = Math.max(1, number(options.page, 1));
    const perPage = Math.max(10, Math.min(100, number(options.per_page || options.perPage, this.perPage)));
    const label = labelSlug(options.label || '');
    const query = clean(options.q || options.search, 200);
    const messageIds = await this.searchMessageIds(query);

    let mailboxQuery = MailMailboxItem.forUser(uid);
    if (folder === 'starred') mailboxQuery = mailboxQuery.where('starred', true).where('folder', '!=', 'trash');
    else mailboxQuery = mailboxQuery.where('folder', folder);
    if (label) mailboxQuery = mailboxQuery.where('labels', label);
    if (bool(options.unread, false)) mailboxQuery = mailboxQuery.where('unread', true);
    if (messageIds) {
      if (messageIds.length === 0) return { data: [], meta: { total: 0, per_page: perPage, current_page: page, last_page: 0, from: 0, to: 0 } };
      mailboxQuery = mailboxQuery.whereIn('message_id', messageIds);
    }

    const result = await mailboxQuery.latest('updatedAt').paginate(perPage, page);
    const items = result.data || [];

    // Normalize every foreign ObjectId to the canonical hex string. RawMongo
    // safely casts valid 24-character strings for `_id` queries, and using the
    // same representation for Map keys prevents BSON implementation mismatches.
    const ids = [...new Set(
      items
        .map((item) => idOf(value(item, 'message_id', null)))
        .filter(Boolean),
    )];

    const messages = ids.length
      ? await MailMessage.query().whereIn('_id', ids).get()
      : [];

    const messageMap = new Map(
      messages.map((message) => [idOf(message), message]),
    );

    const data = [];
    const orphanedMessageIds = [];

    for (const item of items) {
      const messageId = idOf(value(item, 'message_id', null));
      const message = messageMap.get(messageId) || null;

      if (!message) {
        if (messageId) orphanedMessageIds.push(messageId);
        continue;
      }

      const dto = this.messageListDto(message, item, uid);
      if (dto) data.push(dto);
    }

    if (orphanedMessageIds.length) {
      this.logger?.warn?.('[MailboxService] Mailbox items reference missing messages.', {
        user_id: uid,
        folder,
        message_ids: orphanedMessageIds.slice(0, 25),
        orphaned_count: orphanedMessageIds.length,
      });
    }

    return {
      data,
      meta: {
        ...(result.meta || {}),
        joined: data.length,
        orphaned: orphanedMessageIds.length,
      },
    };
  }

  messageListDto(message, mailboxItem, viewerId) {
    if (!message || !mailboxItem) return null;
    const from = addressDto(value(message, 'from', null));
    const to = arr(value(message, 'to', [])).map(addressDto).filter(Boolean);
    const sender = clean(value(message, 'created_by', '')) === viewerId || from?.user_id === viewerId;
    const counterpart = sender ? (to[0] || from) : from;

    return {
      id: idOf(message),
      thread_id: idOf(value(message, 'thread_id', '')),
      mailbox_item_id: idOf(mailboxItem),
      folder: value(mailboxItem, 'folder', 'inbox'),
      unread: value(mailboxItem, 'unread', true) === true,
      starred: value(mailboxItem, 'starred', false) === true,
      important: value(mailboxItem, 'important', false) === true,
      labels: arr(value(mailboxItem, 'labels', [])),
      subject: value(message, 'subject', '') || '(No subject)',
      snippet: value(message, 'snippet', ''),
      status: value(message, 'status', 'received'),
      direction: value(message, 'direction', 'inbound'),
      from,
      to,
      counterpart,
      attachment_count: number(value(message, 'attachment_count', 0), 0),
      has_attachments: value(message, 'has_attachments', false) === true,
      occurred_at: dateValue(
        value(message, 'received_at', null)
        || value(message, 'sent_at', null)
        || value(message, 'scheduled_at', null)
        || value(message, 'createdAt', null),
      ),
      updated_at: dateValue(value(message, 'updatedAt', null)),
    };
  }

  async mailboxItem(userId, messageId) {
    const oid = objectId(messageId);
    if (!oid) return null;
    return MailMailboxItem.forUser(userId).where('message_id', oid).first();
  }

  async show(user, messageId, options = {}) {
    const uid = idOf(user);
    const item = await this.mailboxItem(uid, messageId);
    if (!item) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');
    const message = await MailMessage.find(messageId);
    if (!message) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');

    if (value(item, 'unread', true) === true && options.markRead !== false) {
      item.markRead();
      await item.save();
      await this.realtime?.emit?.('mail:message:read', { message_id: idOf(message), unread: false }, [uid]);
    }

    const threadId = value(message, 'thread_id', null);
    let threadMessages = [message];
    if (threadId) {
      const threadItems = await MailMailboxItem.forUser(uid).where('thread_id', threadId).get();
      const threadMessageIds = threadItems.map((row) => value(row, 'message_id', null)).filter(Boolean);
      if (threadMessageIds.length) {
        threadMessages = await MailMessage.query().whereIn('_id', threadMessageIds).orderBy('createdAt', 'asc').get();
      }
    }

    const attachments = await MailAttachment.forMessage(value(message, '_id', null)).get();
    let events = [];
    const senderAddress = value(message, 'from', {}) || {};
    const sender = clean(value(message, 'created_by', '')) === uid || clean(value(senderAddress, 'user_id', '')) === uid;
    if (sender || isAdmin(user)) events = await MailDeliveryEvent.forMessage(value(message, '_id', null)).take(100).get();

    return {
      message: this.messageDto(message, item, uid, attachments, events),
      thread: threadMessages.map((row) => this.messageDto(row, null, uid, [], [])),
    };
  }

  messageDto(message, mailboxItem, viewerId, attachments = [], deliveryEvents = []) {
    const sender = clean(value(message, 'created_by', '')) === viewerId
      || clean(value(value(message, 'from', {}), 'user_id', '')) === viewerId;
    const bcc = sender ? arr(value(message, 'bcc', [])).map(addressDto).filter(Boolean) : [];
    return {
      id: idOf(message),
      thread_id: idOf(value(message, 'thread_id', '')),
      mailbox_item_id: mailboxItem ? idOf(mailboxItem) : '',
      folder: mailboxItem ? value(mailboxItem, 'folder', '') : '',
      unread: mailboxItem ? value(mailboxItem, 'unread', false) === true : false,
      starred: mailboxItem ? value(mailboxItem, 'starred', false) === true : false,
      important: mailboxItem ? value(mailboxItem, 'important', false) === true : false,
      labels: mailboxItem ? arr(value(mailboxItem, 'labels', [])) : [],
      direction: value(message, 'direction', 'inbound'),
      status: value(message, 'status', 'received'),
      provider: value(message, 'provider', ''),
      provider_message_id: value(message, 'provider_message_id', ''),
      message_id_header: value(message, 'message_id_header', ''),
      in_reply_to: value(message, 'in_reply_to', ''),
      references: arr(value(message, 'references', [])),
      from: addressDto(value(message, 'from', null)),
      to: arr(value(message, 'to', [])).map(addressDto).filter(Boolean),
      cc: arr(value(message, 'cc', [])).map(addressDto).filter(Boolean),
      bcc,
      reply_to: addressDto(value(message, 'reply_to', null)),
      subject: value(message, 'subject', '') || '(No subject)',
      text: value(message, 'text', ''),
      html: value(message, 'html', ''),
      snippet: value(message, 'snippet', ''),
      attachment_count: number(value(message, 'attachment_count', 0), 0),
      attachments: attachments.map(MailUploadService.dto),
      scheduled_at: dateValue(value(message, 'scheduled_at', null)),
      sent_at: dateValue(value(message, 'sent_at', null)),
      received_at: dateValue(value(message, 'received_at', null)),
      delivered_at: dateValue(value(message, 'delivered_at', null)),
      failed_at: dateValue(value(message, 'failed_at', null)),
      failure_reason: value(message, 'failure_reason', ''),
      created_at: dateValue(value(message, 'createdAt', null)),
      updated_at: dateValue(value(message, 'updatedAt', null)),
      delivery_events: deliveryEvents.map((event) => ({
        id: idOf(event),
        type: value(event, 'event_type', ''),
        recipient: value(event, 'recipient', ''),
        severity: value(event, 'severity', 'info'),
        occurred_at: dateValue(value(event, 'occurred_at', value(event, 'createdAt', null))),
      })),
    };
  }

  async changeState(user, messageId, payload = {}, req = null) {
    const uid = idOf(user);
    const item = await this.mailboxItem(uid, messageId);
    if (!item) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');
    const action = lower(payload.action || payload.state, 80);
    const before = plain(item);

    switch (action) {
      case 'read': item.markRead(); break;
      case 'unread': item.markUnread(); break;
      case 'star': item.star(); break;
      case 'unstar': item.unstar(); break;
      case 'important': item.set('important', true); break;
      case 'not-important': item.set('important', false); break;
      case 'archive': item.moveTo('archive'); break;
      case 'trash': item.moveTo('trash'); break;
      case 'restore': item.restore(); break;
      case 'spam': item.moveTo('spam'); break;
      case 'inbox': item.moveTo('inbox'); break;
      case 'add-label': {
        const slug = labelSlug(payload.label);
        if (slug) item.set('labels', [...new Set([...arr(value(item, 'labels', [])), slug])]);
        break;
      }
      case 'remove-label': {
        const slug = labelSlug(payload.label);
        item.set('labels', arr(value(item, 'labels', [])).filter((entry) => entry !== slug));
        break;
      }
      case 'delete-permanently': {
        if (value(item, 'folder', '') !== 'trash') throw httpError(409, 'Move the message to Trash before deleting it permanently.', 'MAIL_DELETE_REQUIRES_TRASH');
        await item.delete();
        await this.activity?.log?.({ req, action: 'message.permanently_deleted', mailboxItem: item, before });
        await this.realtime?.emit?.('mail:mailbox:changed', { action, message_id: messageId }, [uid]);
        return { deleted: true };
      }
      default: throw httpError(422, 'Unsupported mailbox action.', 'MAIL_ACTION_INVALID', { action });
    }

    await item.save();
    await this.activity?.log?.({ req, action: `message.${action}`, mailboxItem: item, before, after: plain(item) });
    await this.realtime?.emit?.('mail:mailbox:changed', { action, message_id: messageId }, [uid]);
    return { item: plain(item) };
  }

  async bulk(user, payload = {}, req = null) {
    const ids = [...new Set(arr(payload.message_ids || payload.messageIds || payload.ids).map(String).filter(Boolean))].slice(0, 500);
    if (!ids.length) throw httpError(422, 'Select at least one message.', 'MAIL_MESSAGES_REQUIRED');
    const results = [];
    for (const id of ids) {
      try { results.push({ id, ok: true, result: await this.changeState(user, id, payload, req) }); }
      catch (error) { results.push({ id, ok: false, message: error?.message || String(error), code: error?.code || 'MAIL_ACTION_FAILED' }); }
      if ((results.length & 31) === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    return results;
  }

  async contacts(user, options = {}) {
    const query = clean(options.q || options.search, 120);
    let usersQuery = User.query().where('status', 'active');
    if (query) usersQuery = usersQuery.whereAny(['name', 'first_name', 'last_name', 'email', 'username'], 'like', `%${query}%`);
    const users = await usersQuery.orderBy('name', 'asc').take(Math.max(10, Math.min(200, number(options.limit, 100)))).get();
    return users.map(publicUser).filter((item) => item?.email);
  }

  async createLabel(user, payload = {}, req = null) {
    const uid = idOf(user);
    const name = clean(payload.name, 80);
    if (!name) throw httpError(422, 'Label name is required.', 'MAIL_LABEL_NAME_REQUIRED');
    const slug = MailLabel.slugify(payload.slug || name);
    let label = await MailLabel.forUser(uid).where('slug', slug).first();
    if (label) {
      label.set('active', true).set('name', name).set('color', clean(payload.color, 40) || 'primary');
      await label.save();
    } else {
      label = await MailLabel.create({ user_id: uid, name, slug, color: clean(payload.color, 40) || 'primary', order: number(payload.order, 100), system: false, active: true });
    }
    await this.activity?.log?.({ req, action: 'label.created', details: { label_id: idOf(label), name, slug } });
    return label;
  }

  async deleteLabel(user, labelId, req = null) {
    const uid = idOf(user);
    const label = await MailLabel.find(labelId);
    if (!label || value(label, 'user_id', '') !== uid) throw httpError(404, 'Label not found.', 'MAIL_LABEL_NOT_FOUND');
    if (value(label, 'system', false) === true) throw httpError(409, 'System labels cannot be deleted.', 'MAIL_LABEL_SYSTEM');
    label.set('active', false);
    await label.save();
    const items = await MailMailboxItem.forUser(uid).where('labels', value(label, 'slug', '')).get();
    for (const item of items) {
      item.set('labels', arr(value(item, 'labels', [])).filter((slug) => slug !== value(label, 'slug', '')));
      await item.save();
    }
    await this.activity?.log?.({ req, action: 'label.deleted', details: { label_id: idOf(label) } });
    return label;
  }

  async activityForMessage(user, messageId, options = {}) {
    const uid = idOf(user);
    const item = await this.mailboxItem(uid, messageId);
    if (!item) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');
    const rows = await MailActivityLog.forMessage(objectId(messageId)).take(Math.max(10, Math.min(200, number(options.limit, 100)))).get();
    return rows.map((row) => ({
      id: idOf(row),
      action: value(row, 'action', ''),
      actor_id: value(row, 'actor_id', ''),
      details: value(row, 'details', {}),
      created_at: dateValue(value(row, 'createdAt', null)),
    }));
  }
}