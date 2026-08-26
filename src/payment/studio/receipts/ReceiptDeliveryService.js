'use strict';

import { PaymentOperationDeniedError } from '../errors/PaymentStudioError.js';

export class ReceiptDeliveryService {
  constructor(options = {}) { this.app = options.app || null; this.mailStudio = options.mailStudio || null; this.mail = options.mail || null; this.events = options.events || null; this.defaultMailable = options.defaultMailable || 'PaymentReceiptMail'; }
  async deliver(snapshot, options = {}) {
    const recipient = options.to || options.email; if (!recipient) throw new PaymentOperationDeniedError('Receipt delivery requires a recipient.', { code: 'PAYMENT_RECEIPT_RECIPIENT_REQUIRED' });
    const payload = { receipt: snapshot.toJSON?.() || snapshot, to: recipient, locale: options.locale || snapshot.locale, tenantId: snapshot.tenantId, correlationId: options.correlationId || null };
    let result;
    if (this.mailStudio?.queue) result = await this.mailStudio.queue(options.mailable || this.defaultMailable, { data: payload, to: recipient, idempotencyKey: options.idempotencyKey || `receipt:${snapshot.id}:${recipient}` });
    else if (this.mail?.send) result = await this.mail.send({ to: recipient, subject: options.subject || `Receipt ${snapshot.number}`, html: options.html, text: options.text, metadata: { receiptId: snapshot.id, transactionId: snapshot.transactionId } });
    else throw new PaymentOperationDeniedError('RawNode Mail Studio or Mail manager is required for receipt delivery.', { code: 'PAYMENT_RECEIPT_MAIL_UNAVAILABLE' });
    await dispatch(this.events, 'payment:receipt:delivered', { receiptId: snapshot.id, transactionId: snapshot.transactionId, tenantId: snapshot.tenantId, provider: result?.provider || null });
    return { ok: true, receiptId: snapshot.id, delivery: result };
  }
}
async function dispatch(events, name, payload) { try { if (typeof events?.dispatch === 'function') return await events.dispatch(name, payload); if (typeof events?.emit === 'function') return events.emit(name, payload); } catch {} }
export default ReceiptDeliveryService;
