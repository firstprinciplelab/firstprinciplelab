// app/Http/Controllers/Webhooks/MailgunWebhookController.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import { idOf, responseStatus } from '#services/Mail/MailSupport.js';

function body(req) {
  return req?.body && typeof req.body === 'object' ? req.body : Object.create(null);
}

function errorPayload(req, error, fallback) {
  return {
    ok: false,
    code: error?.code || 'MAIL_WEBHOOK_ERROR',
    message: error?.message || fallback,
    request_id: req?.requestId || req?.id || '',
  };
}

export default class MailgunWebhookController {
  static properties = ['mail.center'];

  constructor(center = null) {
    this.center = center;
  }

  service(req) {
    if (this.center) return this.center;
    try { return req?.app?.resolve?.('mail.center') || req?.raw?.app?.resolve?.('mail.center'); }
    catch { return null; }
  }

  async inbound(req, res) {
    try {
      const result = await this.service(req).inbound.receive(req);
      return res.status(result.accepted === false ? 202 : 200).json({
        ok: true,
        accepted: result.accepted !== false,
        duplicate: result.duplicate === true,
        reason: result.reason,
        message_id: result.message ? idOf(result.message) : '',
        recipients: result.recipients || [],
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not process inbound email.'));
    }
  }

  async events(req, res) {
    try {
      const result = await this.service(req).inbound.recordDeliveryEvent(body(req), req);
      return res.json({
        ok: true,
        duplicate: result.duplicate === true,
        event_id: result.event ? idOf(result.event) : '',
        message_id: result.message ? idOf(result.message) : '',
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not process mail event.'));
    }
  }
}

export { MailgunWebhookController };
