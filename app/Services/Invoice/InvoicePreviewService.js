// app/Services/Invoice/InvoicePreviewService.js

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { ObjectId } from '#rawmongo';
import { User } from '#models/User.js';
import { Order } from '#models/Order.js';
import Invoice from '#models/Invoice.js';
import InvoicePayment from '#models/InvoicePayment.js';
import InvoiceDelivery from '#models/InvoiceDelivery.js';
import InvoiceActivityLog from '#models/InvoiceActivityLog.js';
import InvoiceService, { formatMoney, effectiveStatus } from './InvoiceService.js';
import InvoicePdfService, { formatInvoiceDate } from './InvoicePdfService.js';

const PAYMENT_METHODS = new Set(['cash', 'mobile_money', 'card', 'bank_transfer', 'credit', 'other']);
const ALLOW_OVERPAYMENT = process.env.INVOICE_ALLOW_OVERPAYMENT === 'true';

function clean(value, max = 4000) {
  return String(value ?? '').trim().slice(0, max);
}

function lower(value) {
  return clean(value).toLowerCase();
}

function number(value, fallback = 0) {
  const out = Number(value);
  return Number.isFinite(out) ? out : fallback;
}

function asDate(value, fallback = null) {
  if (!value) return fallback;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? fallback : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function idOf(input) {
  if (input === undefined || input === null) return '';
  if (typeof input === 'string' || typeof input === 'number' || typeof input === 'bigint') return String(input);
  try { if (typeof input?.toHexString === 'function') return input.toHexString(); } catch {}
  if (typeof input?.get === 'function') return idOf(input.get('_id') ?? input.get('id'));
  if (input?._id !== undefined) return idOf(input._id);
  if (input?.id !== undefined) return idOf(input.id);
  try { return String(input); } catch { return ''; }
}

function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const result = model.get(key);
    return result === undefined ? fallback : result;
  }
  return model[key] === undefined ? fallback : model[key];
}

function plain(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function objectId(input) {
  if (!input) return null;
  if (input?._bsontype === 'ObjectId') return input;
  const id = idOf(input);
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#039;',
    '"': '&quot;',
  })[char]);
}

function safeEmail(value) {
  const email = clean(value, 320).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function randomKey(prefix = 'inv') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(12).toString('hex')}`;
}

function methodLabel(method) {
  const map = {
    cash: 'Cash',
    mobile_money: 'Mobile Money',
    card: 'Card',
    bank_transfer: 'Bank Transfer',
    credit: 'Credit',
    other: 'Other',
  };
  return map[lower(method)] || clean(method) || 'Other';
}

function statusTone(status) {
  const map = {
    draft: 'secondary',
    issued: 'primary',
    sent: 'info',
    viewed: 'info',
    partial: 'warning',
    paid: 'success',
    overdue: 'danger',
    void: 'dark',
    cancelled: 'dark',
  };
  return map[lower(status)] || 'secondary';
}

function deliveryTone(status) {
  const map = {
    queued: 'secondary',
    sent: 'info',
    delivered: 'success',
    failed: 'danger',
    bounced: 'danger',
    downloaded: 'primary',
    printed: 'secondary',
  };
  return map[lower(status)] || 'secondary';
}

function requestMeta(req = null) {
  const headers = req?.headers || {};
  const forwarded = clean(headers['x-forwarded-for'] || headers['X-Forwarded-For']);
  return {
    request_id: clean(req?.id || req?.requestId || headers['x-request-id'] || headers['X-Request-Id'], 200),
    ip: forwarded.split(',')[0].trim() || clean(req?.ip || req?.socket?.remoteAddress, 128),
    user_agent: clean(headers['user-agent'] || headers['User-Agent'], 500),
  };
}

function companyProfile() {
  return {
    name: clean(process.env.INVOICE_COMPANY_NAME || process.env.APP_NAME || 'Mama Africa VIP', 180),
    address: clean(process.env.INVOICE_COMPANY_ADDRESS || 'Kigali, Rwanda', 500),
    phone: clean(process.env.INVOICE_COMPANY_PHONE || '', 80),
    email: clean(process.env.INVOICE_COMPANY_EMAIL || process.env.MAIL_FROM_ADDRESS || '', 320),
    website: clean(process.env.INVOICE_COMPANY_WEBSITE || process.env.PUBLIC_SITE_URL || 'https://mamaafricavip.com', 500),
    tin: clean(process.env.INVOICE_COMPANY_TIN || '', 120),
    bank_name: clean(process.env.INVOICE_BANK_NAME || '', 180),
    bank_account: clean(process.env.INVOICE_BANK_ACCOUNT || '', 180),
    bank_swift: clean(process.env.INVOICE_BANK_SWIFT || '', 120),
    mobile_money: clean(process.env.INVOICE_MOBILE_MONEY || '', 180),
    footer: clean(process.env.INVOICE_FOOTER || 'Thank you for your business.', 500),
  };
}

function paymentDto(payment, currency) {
  const doc = plain(payment) || {};
  const amount = number(doc.amount, 0);
  const paidAt = asDate(doc.paid_at || doc.createdAt);
  return {
    ...doc,
    id: idOf(doc._id || doc.id),
    amount,
    amount_display: formatMoney(amount, currency),
    method: doc.method || 'cash',
    method_label: methodLabel(doc.method),
    paid_at: paidAt?.toISOString() || '',
    paid_at_display: paidAt ? formatInvoiceDate(paidAt) : '—',
    status: doc.status || 'posted',
  };
}

function deliveryDto(delivery) {
  const doc = plain(delivery) || {};
  const sentAt = asDate(doc.sent_at || doc.createdAt);
  return {
    ...doc,
    id: idOf(doc._id || doc.id),
    status: doc.status || 'queued',
    status_tone: deliveryTone(doc.status),
    sent_at: sentAt?.toISOString() || '',
    sent_at_display: sentAt ? formatInvoiceDate(sentAt) : '—',
  };
}

function activityDto(activity) {
  const doc = plain(activity) || {};
  const at = asDate(doc.createdAt);
  return {
    ...doc,
    id: idOf(doc._id || doc.id),
    created_at: at?.toISOString() || '',
    created_at_display: at ? new Intl.DateTimeFormat('en-RW', {
      year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).format(at) : '—',
  };
}

export default class InvoicePreviewService {
  constructor({ invoices = null, pdf = null, logger = console } = {}) {
    this.invoices = invoices || new InvoiceService({ logger });
    this.pdf = pdf || new InvoicePdfService();
    this.logger = logger || console;
  }

  async latest() {
    return Invoice.active().latest('issue_date').first();
  }

  async find(idOrNumber) {
    return this.invoices.find(idOrNumber);
  }

  async actorName(actorId) {
    const id = clean(actorId, 120);
    if (!id) return '';
    const user = await User.find(id).catch(() => null);
    if (!user) return '';
    return clean(value(user, 'name', value(user, 'fullName', value(user, 'email', ''))), 180);
  }

  async details(idOrInvoice) {
    const invoice = typeof idOrInvoice === 'string' ? await this.find(idOrInvoice) : idOrInvoice;
    if (!invoice) return null;

    const invoiceId = idOf(invoice);
    const doc = plain(invoice) || {};
    const currency = clean(doc.currency || 'RWF', 8).toUpperCase();
    const [payments, deliveries, activity, salesperson] = await Promise.all([
      InvoicePayment.forInvoice(invoice).take(100).get().catch(() => []),
      InvoiceDelivery.forInvoice(invoice).take(50).get().catch(() => []),
      InvoiceActivityLog.forInvoice(invoice).take(100).get().catch(() => []),
      this.actorName(doc.created_by || doc.updated_by),
    ]);

    const ledgerPayments = payments.length
      ? payments.map((item) => paymentDto(item, currency))
      : (doc.payments || []).map((item, index) => paymentDto({ ...item, id: `embedded-${index}` }, currency));

    const issueDate = asDate(doc.issue_date || doc.createdAt);
    const dueDate = asDate(doc.due_date);
    const status = effectiveStatus(doc);
    const total = number(doc.total, 0);
    const amountPaid = number(doc.amount_paid, 0);
    const balanceDue = number(doc.balance_due, Math.max(0, total - amountPaid));

    const lineItems = (doc.line_items || []).map((item, index) => ({
      ...item,
      id: idOf(item._id || item.id) || `line-${index}`,
      product_id: idOf(item.product_id),
      product_name: clean(item.product_name || item.name || 'Item', 300),
      description: clean(item.description || '', 2000),
      sku: clean(item.sku || '', 120),
      quantity: number(item.quantity, 0),
      unit_price: number(item.unit_price, 0),
      line_total: number(item.line_total, number(item.unit_price, 0) * number(item.quantity, 0)),
      unit_price_display: formatMoney(item.unit_price, currency),
      line_total_display: formatMoney(item.line_total, currency),
    }));

    const company = { ...companyProfile(), ...(doc.company_snapshot || {}) };
    const row = this.invoices.row(invoice);

    return {
      invoice: {
        ...doc,
        ...row,
        id: invoiceId,
        currency,
        line_items: lineItems,
        subtotal: number(doc.subtotal, 0),
        discount_amount: number(doc.discount_amount, 0),
        tax_amount: number(doc.tax_amount, 0),
        total,
        amount_paid: amountPaid,
        balance_due: balanceDue,
        subtotal_display: formatMoney(doc.subtotal, currency),
        discount_display: formatMoney(doc.discount_amount, currency),
        tax_display: formatMoney(doc.tax_amount, currency),
        total_display: formatMoney(total, currency),
        amount_paid_display: formatMoney(amountPaid, currency),
        balance_due_display: formatMoney(balanceDue, currency),
        issue_date: issueDate?.toISOString() || '',
        issue_date_display: issueDate ? formatInvoiceDate(issueDate) : '—',
        due_date: dueDate?.toISOString() || '',
        due_date_display: dueDate ? formatInvoiceDate(dueDate) : '—',
        status,
        status_label: status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
        status_tone: statusTone(status),
        salesperson: salesperson || clean(doc.metadata?.employee_name || doc.metadata?.employee || 'Mama Africa VIP Team', 180),
        can_add_payment: balanceDue > 0 && !['void', 'cancelled'].includes(status),
        can_send: Boolean(safeEmail(doc.client_email)) && !['void', 'cancelled'].includes(status),
      },
      company,
      payments: ledgerPayments,
      deliveries: deliveries.map(deliveryDto),
      activity: activity.map(activityDto),
      urls: {
        list: '/app-invoice-list',
        edit: `/app-invoice-edit?id=${encodeURIComponent(invoiceId)}`,
        print: `/admin/invoices/${encodeURIComponent(invoiceId)}/print`,
        download: `/admin/invoices/${encodeURIComponent(invoiceId)}/download`,
        send: `/admin/invoices/${encodeURIComponent(invoiceId)}/send`,
        payment: `/admin/invoices/${encodeURIComponent(invoiceId)}/payments`,
      },
    };
  }

  async log({ invoice, actorId = '', action, before = null, after = null, details = {}, req = null }) {
    const meta = requestMeta(req);
    const row = await InvoiceActivityLog.create({
      invoice_id: value(invoice, '_id', objectId(invoice)),
      invoice_number: value(invoice, 'invoice_number', ''),
      actor_id: actorId,
      action,
      before,
      after,
      details,
      ...meta,
    });

    try {
      const app = req?.app || req?.raw?.app || null;
      const events = app?.resolve?.('events') || app?.container?.resolve?.('events');
      await Promise.resolve(events?.dispatch?.(`invoice:${action}`, {
        invoice_id: idOf(invoice),
        invoice_number: value(invoice, 'invoice_number', ''),
        actor_id: actorId,
        details,
      }));
    } catch {}

    return row;
  }

  async recordPayment(idOrNumber, payload = {}, { actor = null, req = null } = {}) {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;

    const before = plain(invoice);
    const status = effectiveStatus(before);
    if (['void', 'cancelled'].includes(status)) {
      const error = new Error('Payments cannot be recorded on a void or cancelled invoice.');
      error.statusCode = 409;
      error.code = 'INVOICE_PAYMENT_FORBIDDEN';
      throw error;
    }

    const amount = number(payload.amount, 0);
    const balance = number(before.balance_due, Math.max(0, number(before.total, 0) - number(before.amount_paid, 0)));
    if (amount <= 0) {
      const error = new Error('Payment amount must be greater than zero.');
      error.statusCode = 422;
      error.code = 'INVOICE_PAYMENT_AMOUNT_INVALID';
      throw error;
    }
    if (!ALLOW_OVERPAYMENT && amount > balance) {
      const error = new Error(`Payment cannot exceed the outstanding balance of ${formatMoney(balance, before.currency)}.`);
      error.statusCode = 422;
      error.code = 'INVOICE_PAYMENT_OVERPAYMENT';
      throw error;
    }

    const method = PAYMENT_METHODS.has(lower(payload.method)) ? lower(payload.method) : 'other';
    const paidAt = asDate(payload.paid_at || payload.date, new Date());
    const reference = clean(payload.reference, 240);
    const notes = clean(payload.notes, 4000);
    const actorId = idOf(actor);
    const key = clean(payload.idempotency_key || payload.client_request_id, 240) || randomKey('invpay');

    const duplicate = await InvoicePayment.query().where('idempotency_key', key).first();
    if (duplicate) {
      const refreshed = await this.find(idOrNumber);
      return { invoice: refreshed, payment: duplicate, duplicate: true };
    }

    const payment = await InvoicePayment.create({
      invoice_id: value(invoice, '_id', null),
      invoice_number: value(invoice, 'invoice_number', ''),
      order_id: value(invoice, 'order_id', null),
      amount,
      currency: before.currency || 'RWF',
      method,
      reference,
      notes,
      paid_at: paidAt,
      status: 'pending',
      idempotency_key: key,
      recorded_by: actorId,
      metadata: { source: 'invoice_preview' },
    });

    try {
      const currentPaid = number(before.amount_paid, 0);
      const total = number(before.total, 0);
      const nextPaid = Math.min(total, currentPaid + amount);
      const nextBalance = Math.max(0, total - nextPaid);
      const paymentStatus = nextBalance <= 0 ? 'paid' : (nextPaid > 0 ? 'partial' : 'unpaid');
      const nextStatus = nextBalance <= 0 ? 'paid' : (nextPaid > 0 ? 'partial' : before.status);
      const version = number(before.version, 1);
      const summary = {
        method,
        amount,
        reference,
        paid_at: paidAt,
        recorded_by: actorId,
        payment_id: idOf(payment),
      };

      const result = await Invoice.updateOne(
        { _id: value(invoice, '_id', null), version, archived_at: null },
        {
          $set: {
            amount_paid: nextPaid,
            balance_due: nextBalance,
            payment_status: paymentStatus,
            status: nextStatus,
            paid_at: nextBalance <= 0 ? paidAt : value(invoice, 'paid_at', null),
            last_payment_at: paidAt,
            updated_by: actorId,
            updatedAt: new Date(),
          },
          $inc: { payment_count: 1, version: 1 },
          $push: { payments: summary },
        },
      );

      if (Number(result?.matchedCount || 0) === 0) {
        const error = new Error('The invoice changed in another session. Reload and try again.');
        error.statusCode = 409;
        error.code = 'INVOICE_VERSION_CONFLICT';
        throw error;
      }

      if (before.order_id) {
        await Order.updateOne(
          { _id: objectId(before.order_id) || before.order_id },
          {
            $set: {
              amount_paid: nextPaid,
              balance_due: nextBalance,
              payment_status: paymentStatus,
              updatedAt: new Date(),
            },
            $push: { payments: summary },
          },
        ).catch((error) => {
          this.logger?.warn?.('[InvoicePreviewService] Order payment synchronization failed:', error?.message || error);
        });
      }

      payment
        .set('status', 'posted')
        .set('posted_at', new Date());
      await payment.save();

      const updated = await this.find(idOrNumber);
      await this.log({
        invoice: updated,
        actorId,
        action: 'payment.recorded',
        before,
        after: plain(updated),
        details: { payment_id: idOf(payment), amount, method, reference },
        req,
      });

      return { invoice: updated, payment, duplicate: false };
    } catch (error) {
      payment
        .set('status', 'failed')
        .set('failed_at', new Date())
        .set('failure_reason', clean(error?.message || error, 2000));
      await payment.save().catch(() => {});
      throw error;
    }
  }

  async sendInvoice(idOrNumber, payload = {}, { actor = null, req = null, mail = null } = {}) {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;

    const doc = plain(invoice);
    const recipient = safeEmail(payload.to || payload.recipient || doc.client_email);
    if (!recipient) {
      const error = new Error('A valid recipient email address is required.');
      error.statusCode = 422;
      error.code = 'INVOICE_RECIPIENT_INVALID';
      throw error;
    }
    if (!mail?.using) {
      const error = new Error('The RawNode mail manager is unavailable.');
      error.statusCode = 503;
      error.code = 'INVOICE_MAIL_UNAVAILABLE';
      throw error;
    }

    const detail = await this.details(invoice);
    const pdf = this.pdf.render(detail);
    const company = detail.company;
    const subject = clean(payload.subject, 500) || `Invoice ${doc.invoice_number} from ${company.name}`;
    const text = clean(payload.message || payload.text, 100_000) || [
      `Hello ${doc.client_name || 'there'},`,
      '',
      `Please find invoice ${doc.invoice_number} attached.`,
      `Total: ${formatMoney(doc.total, doc.currency)}`,
      `Balance due: ${formatMoney(doc.balance_due, doc.currency)}`,
      `Due date: ${formatInvoiceDate(doc.due_date)}`,
      '',
      company.footer || 'Thank you for your business.',
    ].join('\n');
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#222">
      <h2>${escapeHtml(company.name)}</h2>
      <p>Hello ${escapeHtml(doc.client_name || 'there')},</p>
      <p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>
      <table cellpadding="6" cellspacing="0" style="border-collapse:collapse">
        <tr><td><strong>Invoice</strong></td><td>${escapeHtml(doc.invoice_number)}</td></tr>
        <tr><td><strong>Total</strong></td><td>${escapeHtml(formatMoney(doc.total, doc.currency))}</td></tr>
        <tr><td><strong>Balance due</strong></td><td>${escapeHtml(formatMoney(doc.balance_due, doc.currency))}</td></tr>
        <tr><td><strong>Due date</strong></td><td>${escapeHtml(formatInvoiceDate(doc.due_date))}</td></tr>
      </table>
      <p>The PDF invoice is attached to this email.</p>
    </div>`;

    const actorId = idOf(actor);
    const provider = clean(payload.provider || process.env.MAIL_PROVIDER || process.env.MAIL_DEFAULT_PROVIDER || 'mailgun', 80);
    const fromAddress = safeEmail(process.env.MAIL_FROM_ADDRESS || process.env.AUTH_MAIL_FROM);
    const fromName = clean(process.env.MAIL_FROM_NAME || process.env.APP_NAME || company.name, 180);
    if (!fromAddress) {
      const error = new Error('MAIL_FROM_ADDRESS is not configured with a valid email address.');
      error.statusCode = 503;
      error.code = 'INVOICE_SENDER_INVALID';
      throw error;
    }
    const key = clean(payload.idempotency_key || payload.client_request_id, 240) || randomKey('invsend');

    const duplicate = await InvoiceDelivery.query().where('idempotency_key', key).first();
    if (duplicate && ['sent', 'delivered'].includes(value(duplicate, 'status', ''))) {
      return { invoice, delivery: duplicate, duplicate: true };
    }

    const delivery = duplicate || await InvoiceDelivery.create({
      invoice_id: value(invoice, '_id', null),
      invoice_number: doc.invoice_number,
      channel: 'email',
      recipient,
      recipient_name: doc.client_name || '',
      subject,
      provider,
      status: 'queued',
      idempotency_key: key,
      recorded_by: actorId,
      metadata: { source: 'invoice_preview' },
    });

    try {
      let builder = mail
        .using(provider)
        .from(fromAddress, fromName)
        .to(recipient, { name: doc.client_name || '' })
        .subject(subject)
        .text(text)
        .html(html);

      if (typeof builder.attachStream === 'function') {
        builder = builder.attachStream(`${doc.invoice_number}.pdf`, Readable.from(pdf), 'application/pdf');
      } else if (typeof builder.attach === 'function') {
        builder = builder.attach(`${doc.invoice_number}.pdf`, pdf, 'application/pdf');
      }
      if (typeof builder.idempotencyKey === 'function') builder.idempotencyKey(key);
      else if (typeof builder.idempotency === 'function') builder.idempotency(key);
      if (typeof builder.metadata === 'function') {
        builder.metadata({ invoice_id: idOf(invoice), invoice_number: doc.invoice_number, type: 'invoice' });
      }

      const result = await builder.send({ provider });
      const now = new Date();
      delivery
        .set('status', 'sent')
        .set('provider_message_id', clean(result?.id, 500))
        .set('sent_at', now)
        .set('metadata', { ...(value(delivery, 'metadata', {}) || {}), result_status: result?.status, status_code: result?.statusCode });
      await delivery.save();

      const preserve = ['paid', 'partial', 'overdue'].includes(effectiveStatus(doc));
      await Invoice.updateOne(
        { _id: value(invoice, '_id', null), archived_at: null },
        {
          $set: {
            delivery_status: 'sent',
            status: preserve ? doc.status : 'sent',
            sent_at: value(invoice, 'sent_at', null) || now,
            last_sent_at: now,
            last_delivery_error: '',
            updated_by: actorId,
            updatedAt: now,
          },
          $inc: { sent_count: 1, delivery_count: 1, version: 1 },
        },
      );

      const updated = await this.find(idOrNumber);
      await this.log({
        invoice: updated,
        actorId,
        action: 'invoice.sent',
        before: doc,
        after: plain(updated),
        details: { delivery_id: idOf(delivery), recipient, provider, provider_message_id: result?.id || '' },
        req,
      });

      return { invoice: updated, delivery, provider_result: result, duplicate: false };
    } catch (error) {
      const message = clean(error?.message || error, 2000);
      delivery
        .set('status', 'failed')
        .set('failed_at', new Date())
        .set('failure_reason', message);
      await delivery.save().catch(() => {});
      await Invoice.updateOne(
        { _id: value(invoice, '_id', null) },
        { $set: { delivery_status: 'failed', last_delivery_error: message, updatedAt: new Date() }, $inc: { delivery_count: 1, version: 1 } },
      ).catch(() => {});
      await this.log({ invoice, actorId, action: 'invoice.send_failed', before: doc, details: { recipient, provider, error: message }, req }).catch(() => {});
      throw error;
    }
  }

  async pdfFor(idOrNumber) {
    const detail = await this.details(idOrNumber);
    if (!detail) return null;
    return { detail, buffer: this.pdf.render(detail) };
  }

  async recordAccess(idOrNumber, action, { actor = null, req = null } = {}) {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;
    const actorId = idOf(actor);
    await InvoiceDelivery.create({
      invoice_id: value(invoice, '_id', null),
      invoice_number: value(invoice, 'invoice_number', ''),
      channel: action === 'printed' ? 'print' : 'download',
      status: action === 'printed' ? 'printed' : 'downloaded',
      recorded_by: actorId,
      metadata: requestMeta(req),
    }).catch(() => {});
    await this.log({ invoice, actorId, action: `invoice.${action}`, details: {}, req }).catch(() => {});
    return invoice;
  }

  printableHtml(detail = {}) {
    const invoice = detail.invoice || {};
    const company = detail.company || {};
    const items = invoice.line_items || [];
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(invoice.invoice_number || 'Invoice')}</title>
  <style>
    body{font-family:Arial,sans-serif;color:#222;margin:0;background:#fff}.page{max-width:900px;margin:0 auto;padding:32px}.header{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #222;padding-bottom:18px}.muted{color:#666}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:28px 0}table{width:100%;border-collapse:collapse}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}th{background:#f4f4f4}.num{text-align:right}.totals{margin-left:auto;width:320px;margin-top:22px}.totals td{border:0}.grand{font-size:18px;font-weight:bold;border-top:2px solid #222!important}.actions{margin:20px 0}.badge{display:inline-block;padding:6px 10px;border-radius:20px;background:#eee}@media print{.actions{display:none}.page{padding:0}@page{size:A4;margin:12mm}}
  </style>
</head>
<body>
  <div class="page">
    <div class="actions"><button onclick="window.print()">Print</button></div>
    <div class="header">
      <div><h1>${escapeHtml(company.name || 'Mama Africa VIP')}</h1><div class="muted">${escapeHtml(company.address || '')}</div><div class="muted">${escapeHtml(company.phone || '')}</div><div class="muted">${escapeHtml(company.email || '')}</div></div>
      <div><h2>INVOICE</h2><div><strong>#${escapeHtml(invoice.invoice_number || '')}</strong></div><div>Issued: ${escapeHtml(invoice.issue_date_display || '')}</div><div>Due: ${escapeHtml(invoice.due_date_display || '')}</div><div class="badge">${escapeHtml(invoice.status_label || '')}</div></div>
    </div>
    <div class="grid">
      <div><h3>Invoice To</h3><div>${escapeHtml(invoice.client_name || 'Walk-in customer')}</div><div class="muted">${escapeHtml(invoice.client_email || '')}</div><div class="muted">${escapeHtml(invoice.client_phone || '')}</div></div>
      <div><h3>Payment Details</h3><div>Balance: <strong>${escapeHtml(invoice.balance_due_display || '')}</strong></div><div>${escapeHtml(company.bank_name || '')}</div><div>${escapeHtml(company.bank_account || '')}</div><div>${escapeHtml(company.mobile_money || '')}</div></div>
    </div>
    <table><thead><tr><th>Item</th><th>Description</th><th class="num">Unit</th><th class="num">Qty</th><th class="num">Total</th></tr></thead><tbody>
      ${items.map((item) => `<tr><td>${escapeHtml(item.product_name || '')}<div class="muted">${escapeHtml(item.sku || '')}</div></td><td>${escapeHtml(item.description || '')}</td><td class="num">${escapeHtml(item.unit_price_display || '')}</td><td class="num">${escapeHtml(item.quantity)}</td><td class="num">${escapeHtml(item.line_total_display || '')}</td></tr>`).join('')}
    </tbody></table>
    <table class="totals"><tr><td>Subtotal</td><td class="num">${escapeHtml(invoice.subtotal_display || '')}</td></tr><tr><td>Discount</td><td class="num">${escapeHtml(invoice.discount_display || '')}</td></tr><tr><td>Tax</td><td class="num">${escapeHtml(invoice.tax_display || '')}</td></tr><tr class="grand"><td>Total</td><td class="num">${escapeHtml(invoice.total_display || '')}</td></tr><tr><td>Paid</td><td class="num">${escapeHtml(invoice.amount_paid_display || '')}</td></tr><tr><td>Balance Due</td><td class="num"><strong>${escapeHtml(invoice.balance_due_display || '')}</strong></td></tr></table>
    ${invoice.notes ? `<p><strong>Note:</strong> ${escapeHtml(invoice.notes)}</p>` : ''}
    ${invoice.terms ? `<p><strong>Terms:</strong> ${escapeHtml(invoice.terms)}</p>` : ''}
    <p class="muted">${escapeHtml(company.footer || 'Thank you for your business.')}</p>
  </div>
</body>
</html>`;
  }
}

export { companyProfile, paymentDto, deliveryDto, activityDto };
