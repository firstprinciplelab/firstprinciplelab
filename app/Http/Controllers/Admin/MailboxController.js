// app/Http/Controllers/Admin/MailboxController.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import MailAttachment from '#models/MailAttachment.js';
import MailMessage from '#models/MailMessage.js';
import MailMailboxItem from '#models/MailMailboxItem.js';
import {
  clean,
  currentUser,
  currentUserId,
  httpError,
  idOf,
  number,
  objectId,
  responseStatus,
  value,
} from '#services/Mail/MailSupport.js';

function param(req, key, fallback = '') {
  return req?.params?.[key] ?? req?.param?.(key) ?? fallback;
}

function query(req, key, fallback = undefined) {
  if (req?.query?.[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const result = req.input(key, undefined);
    if (result !== undefined) return result;
  }
  return fallback;
}

function body(req) {
  return req?.body && typeof req.body === 'object' ? req.body : Object.create(null);
}

function plain(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

async function resolveUser(req) {
  const direct = currentUser(req);
  if (direct && typeof direct !== 'function') return direct;
  if (typeof req?.auth?.user === 'function') {
    const user = await req.auth.user();
    if (user) return user;
  }
  if (req?.auth?.user && typeof req.auth.user === 'object') return req.auth.user;
  return null;
}

function requestId(req) {
  return clean(req?.requestId || req?.id || req?.header?.('x-request-id'), 200);
}

function errorPayload(req, error, fallback) {
  return {
    ok: false,
    code: error?.code || 'MAIL_ERROR',
    message: error?.message || fallback,
    details: error?.details,
    request_id: requestId(req),
  };
}

function safeFilename(valueToClean) {
  return String(valueToClean || 'attachment')
    .replace(/[\r\n"]/g, '')
    .replace(/[^\w.()\- ]+/g, '_')
    .slice(0, 255) || 'attachment';
}

export default class MailboxController {
  static properties = ['mail.center'];

  constructor(center = null) {
    this.center = center;
  }

  service(req) {
    if (this.center) return this.center;
    try { return req?.app?.resolve?.('mail.center') || req?.raw?.app?.resolve?.('mail.center'); }
    catch { return null; }
  }

  async actor(req) {
    const user = await resolveUser(req);
    if (!user) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    // Normalize the authenticated principal for downstream audit/upload helpers.
    if (!req.user) req.user = user;
    if (!req.authUser) req.authUser = user;
    return user;
  }

  async index(req, res) {
    const user = await this.actor(req);
    return res.render('app-email', { user: plain(user) });
  }

  async bootstrap(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      return res.json({ ok: true, ...(await center.mailbox.bootstrap(user)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not initialize mailbox.'));
    }
  }

  async messages(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const result = await center.mailbox.list(user, {
        folder: query(req, 'folder', 'inbox'),
        q: query(req, 'q', ''),
        label: query(req, 'label', ''),
        unread: query(req, 'unread', false),
        page: query(req, 'page', 1),
        per_page: query(req, 'per_page', query(req, 'perPage', undefined)),
      });
      return res.json({ ok: true, ...result, counts: await center.mailbox.counts(idOf(user)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load messages.'));
    }
  }

  async show(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const result = await center.mailbox.show(user, param(req, 'id'));
      return res.json({ ok: true, ...result, counts: await center.mailbox.counts(idOf(user)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load message.'));
    }
  }

  async saveDraft(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const result = await center.dispatch.saveDraft({ actor: user, payload: body(req), req });
      return res.status(201).json({
        ok: true,
        message: 'Draft saved.',
        draft: center.mailbox.messageDto(result.message, result.mailboxItem, idOf(user), result.attachments, []),
        draft_token: result.draftToken,
        counts: await center.mailbox.counts(idOf(user)),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not save draft.'));
    }
  }

  async updateDraft(req, res) {
    const payload = { ...body(req), message_id: param(req, 'id') };
    req.body = payload;
    return this.saveDraft(req, res);
  }

  async send(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const result = await center.dispatch.send({ actor: user, payload: body(req), req });
      const message = result.message;
      return res.status(result.scheduled ? 202 : 201).json({
        ok: true,
        duplicate: result.duplicate === true,
        scheduled: result.scheduled === true,
        message: result.scheduled ? 'Email scheduled.' : 'Email sent.',
        mail: center.mailbox.messageDto(message, null, idOf(user), [], []),
        counts: await center.mailbox.counts(idOf(user)),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not send email.'));
    }
  }

  async reply(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const parentResult = await center.mailbox.show(user, param(req, 'id'), { markRead: false });
      const parent = parentResult.message;
      const from = parent?.from?.address || '';
      const subject = /^re\s*:/i.test(parent?.subject || '') ? parent.subject : `Re: ${parent?.subject || ''}`;
      const payload = {
        ...body(req),
        to: body(req).to || [from],
        subject: body(req).subject || subject,
        thread_id: parent.thread_id,
        in_reply_to: parent.id ? (parentResult.message.message_id_header || '') : '',
        references: [...new Set([...(parent.references || []), parent.message_id_header || ''].filter(Boolean))],
      };
      const result = await center.dispatch.send({ actor: user, payload, req });
      return res.status(201).json({ ok: true, message: 'Reply sent.', mail: center.mailbox.messageDto(result.message, null, idOf(user), [], []) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not send reply.'));
    }
  }

  async state(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const result = await center.mailbox.changeState(user, param(req, 'id'), body(req), req);
      return res.json({ ok: true, message: 'Mailbox updated.', ...result, counts: await center.mailbox.counts(idOf(user)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update mailbox.'));
    }
  }

  async bulk(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const results = await center.mailbox.bulk(user, body(req), req);
      return res.json({ ok: true, message: 'Bulk action completed.', results, counts: await center.mailbox.counts(idOf(user)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update selected messages.'));
    }
  }

  async contacts(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      return res.json({ ok: true, data: await center.mailbox.contacts(user, { q: query(req, 'q', ''), limit: query(req, 'limit', 100) }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load contacts.'));
    }
  }

  async createLabel(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const label = await center.mailbox.createLabel(user, body(req), req);
      return res.status(201).json({ ok: true, message: 'Label created.', label: plain(label) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create label.'));
    }
  }

  async deleteLabel(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const label = await center.mailbox.deleteLabel(user, param(req, 'id'), req);
      return res.json({ ok: true, message: 'Label deleted.', label: plain(label) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not delete label.'));
    }
  }

  async activity(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      return res.json({ ok: true, data: await center.mailbox.activityForMessage(user, param(req, 'id'), { limit: query(req, 'limit', 100) }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load email activity.'));
    }
  }

  async upload(req, res) {
    try {
      const center = this.service(req);
      await this.actor(req);
      const parsed = await center.uploads.parseRequest(req);
      const draftToken = clean(parsed.fields.draft_token || parsed.fields.draftToken, 200);
      const messageId = clean(parsed.fields.message_id || parsed.fields.messageId, 100);
      if (messageId) {
        const userId = currentUserId(req);
        const item = await center.mailbox.mailboxItem(userId, messageId);
        if (!item) throw httpError(404, 'Message not found.', 'MAIL_MESSAGE_NOT_FOUND');
      }
      const stored = await center.uploads.storeFiles({
        req,
        draftToken,
        messageId: messageId && objectId(messageId) ? objectId(messageId) : null,
        source: 'compose',
        files: parsed.files,
      });
      if (messageId) {
        const message = await MailMessage.find(messageId);
        if (message) {
          const count = await MailAttachment.forMessage(value(message, '_id', null)).count();
          message.set('attachment_count', count).set('has_attachments', count > 0);
          await message.save();
        }
      }
      return res.status(201).json({ ok: true, message: `${stored.data.length} attachment(s) uploaded.`, draft_token: stored.draftToken, attachments: stored.data });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not upload attachment.'));
    }
  }

  async downloadAttachment(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const attachment = await MailAttachment.find(param(req, 'id'));
      if (!attachment) throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      const messageId = value(attachment, 'message_id', null);
      if (messageId) {
        const item = await center.mailbox.mailboxItem(idOf(user), idOf(messageId));
        if (!item) throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      } else if (value(attachment, 'uploaded_by', '') !== idOf(user)) {
        throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      }
      const data = await center.uploads.read(attachment);
      const filename = safeFilename(value(attachment, 'filename', 'attachment'));
      const contentType = value(attachment, 'mime_type', 'application/octet-stream');
      const length = Number(value(attachment, 'size', 0) || 0);
      res.header?.('content-type', contentType);
      res.header?.('content-disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
      res.header?.('cache-control', 'private, no-store, max-age=0');
      if (typeof res.stream === 'function') return res.stream(data, { type: contentType, length: length > 0 ? length : undefined });
      const raw = res.raw || res;
      data.pipe(raw);
      return res;
    } catch (error) {
      return res.status(responseStatus(error)).send(error?.message || 'Could not download attachment.');
    }
  }

  async deleteAttachment(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const attachment = await MailAttachment.find(param(req, 'id'));
      if (!attachment) throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      const messageId = value(attachment, 'message_id', null);
      if (messageId) {
        const message = await MailMessage.find(idOf(messageId));
        const owner = message && value(message, 'created_by', '') === idOf(user);
        const draft = message && ['draft', 'scheduled', 'failed', 'cancelled'].includes(value(message, 'status', ''));
        if (!owner || !draft) throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      } else if (value(attachment, 'uploaded_by', '') !== idOf(user)) {
        throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
      }
      await center.uploads.delete(attachment);
      if (messageId) {
        const message = await MailMessage.find(idOf(messageId));
        if (message) {
          const count = await MailAttachment.forMessage(value(message, '_id', null)).count();
          message.set('attachment_count', count).set('has_attachments', count > 0);
          await message.save();
        }
      }
      return res.json({ ok: true, message: 'Attachment deleted.' });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not delete attachment.'));
    }
  }

  async cancelScheduled(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      const message = await center.dispatch.cancelScheduled(user, param(req, 'id'), req);
      return res.json({ ok: true, message: 'Scheduled email cancelled.', mail: plain(message) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not cancel scheduled email.'));
    }
  }

  async realtimeTicket(req, res) {
    try {
      const center = this.service(req);
      const user = await this.actor(req);
      return res.json({ ok: true, ticket: center.tickets.issue(idOf(user)), namespace: '/mail', expires_in: center.tickets.ttl });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not issue realtime ticket.'));
    }
  }

  async health(req, res) {
    try {
      await this.actor(req);
      return res.json({ ok: true, ...this.service(req).health() });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load mail health.'));
    }
  }
}

export { MailboxController };
