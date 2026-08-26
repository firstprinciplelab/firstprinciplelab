// app/Services/Invoice/InvoiceCreateService.js

import crypto from 'node:crypto';
import { ObjectId } from '#rawmongo';
import { Invoice } from '#models/Invoice.js';
import InvoiceSequence from '#models/InvoiceSequence.js';
import { Product } from '#models/Product.js';
import InvoiceActivityLog from '#models/InvoiceActivityLog.js';
import InvoiceService, { formatMoney } from '#app/Services/Invoice/InvoiceService.js';
import InvoicePreviewService from '#app/Services/Invoice/InvoicePreviewService.js';
import InvoiceEditService from '#app/Services/Invoice/InvoiceEditService.js';

const CURRENCIES = new Set([
  'RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CDF', 'ZAR', 'AED', 'CAD', 'AUD', 'JPY',
]);

const UNITS = Object.freeze([
  'each', 'bottle', 'glass', 'plate', 'pack', 'box', 'kg', 'g', 'l', 'ml', 'hour', 'service',
]);

const MAX_LINES = Math.max(1, Math.min(500, Number(process.env.INVOICE_CREATE_MAX_LINES || 100)));
const DEFAULT_DUE_DAYS = Math.max(0, Math.min(3650, Number(process.env.INVOICE_CREATE_DEFAULT_DUE_DAYS || 7)));
const DEFAULT_CURRENCY = String(process.env.INVOICE_DEFAULT_CURRENCY || 'RWF').trim().toUpperCase();
const ALLOW_CUSTOM_NUMBER = process.env.INVOICE_ALLOW_CUSTOM_NUMBER === 'true';
const ALLOW_PRODUCT_CURRENCY_OVERRIDE = process.env.INVOICE_ALLOW_PRODUCT_CURRENCY_OVERRIDE === 'true';

function clean(value, max = 500) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

function lower(value) {
  return clean(value).toLowerCase();
}

function number(value, fallback = 0) {
  const out = Number(value);
  return Number.isFinite(out) ? out : fallback;
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  const text = lower(value);
  if (['1', 'true', 'yes', 'on'].includes(text)) return true;
  if (['0', 'false', 'no', 'off'].includes(text)) return false;
  return fallback;
}

function roundMoney(value) {
  return Math.round((number(value, 0) + Number.EPSILON) * 100) / 100;
}

function asDate(value, fallback = null) {
  if (!value) return fallback;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? fallback : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function addDays(date, days) {
  const out = new Date(date);
  out.setDate(out.getDate() + Number(days || 0));
  return out;
}

function ymd(value) {
  const date = asDate(value);
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function idOf(input) {
  if (input == null) return '';
  if (typeof input === 'string') return input;
  try {
    if (typeof input?.toHexString === 'function') return input.toHexString();
  } catch {}
  if (typeof input?.get === 'function') return idOf(input.get('_id') ?? input.get('id'));
  return idOf(input?._id ?? input?.id ?? String(input));
}

function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const out = model.get(key);
    return out === undefined ? fallback : out;
  }
  return model[key] === undefined ? fallback : model[key];
}

function plain(model) {
  if (!model) return {};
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

function safeEmail(value) {
  const email = clean(value, 190).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function safePhone(value) {
  return clean(value, 40).replace(/[^+0-9().\-\s]/g, '').replace(/\s+/g, ' ');
}

function clientKey({ email, phone, name }) {
  if (email) return `email:${email}`;
  if (phone) return `phone:${phone.replace(/\s+/g, '')}`;
  if (name) return `name:${lower(name)}`;
  return 'walk-in';
}

function normalizeAddress(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    line1: clean(source.line1 || source.address || source.street, 240),
    line2: clean(source.line2, 240),
    city: clean(source.city, 120),
    state: clean(source.state || source.province, 120),
    postal_code: clean(source.postal_code || source.postcode || source.zip, 40),
    country: clean(source.country || 'Rwanda', 120),
  };
}

function csv(value) {
  if (Array.isArray(value)) return value.map((item) => clean(item, 40).toLowerCase()).filter(Boolean);
  return clean(value, 500).split(',').map((item) => clean(item, 40).toLowerCase()).filter(Boolean);
}

function httpError(statusCode, message, code = 'INVOICE_CREATE_FAILED', details = null) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.details = details;
  return error;
}

function requestMeta(req) {
  const header = (name) => req?.header?.(name) || req?.headers?.[String(name).toLowerCase()] || '';
  return {
    request_id: clean(req?.requestId || req?.id || header('x-request-id'), 160),
    ip: clean(header('x-forwarded-for').split(',')[0] || req?.ip || req?.socket?.remoteAddress, 128),
    user_agent: clean(header('user-agent'), 500),
  };
}

function normalizeAction(payload = {}) {
  const action = lower(payload.action || payload.save_mode || payload.mode || 'draft');
  if (['send', 'create_and_send', 'save_and_send'].includes(action)) return 'send';
  if (['issue', 'issued', 'create', 'save_issue'].includes(action)) return 'issue';
  return 'draft';
}

function companySnapshot() {
  return {
    name: clean(process.env.INVOICE_COMPANY_NAME || process.env.APP_NAME || 'Mama Africa VIP', 180),
    address: clean(process.env.INVOICE_COMPANY_ADDRESS || 'Kigali, Rwanda', 500),
    phone: clean(process.env.INVOICE_COMPANY_PHONE, 80),
    email: safeEmail(process.env.INVOICE_COMPANY_EMAIL || process.env.MAIL_FROM_ADDRESS),
    website: clean(process.env.INVOICE_COMPANY_WEBSITE || 'https://mamaafricavip.com', 240),
    tax_id: clean(process.env.INVOICE_COMPANY_TIN, 120).toUpperCase(),
    bank_name: clean(process.env.INVOICE_BANK_NAME, 180),
    bank_account: clean(process.env.INVOICE_BANK_ACCOUNT, 180),
    bank_swift: clean(process.env.INVOICE_BANK_SWIFT, 80).toUpperCase(),
    mobile_money: clean(process.env.INVOICE_MOBILE_MONEY, 120),
    footer: clean(process.env.INVOICE_FOOTER || 'Thank you for your business.', 1000),
  };
}

async function hydrateLines(rawLines, currency) {
  const input = Array.isArray(rawLines) ? rawLines.slice(0, MAX_LINES) : [];
  if (!input.length) {
    throw httpError(422, 'Add at least one invoice item.', 'INVOICE_LINES_REQUIRED');
  }

  const productIds = [
    ...new Set(
      input
        .map((line) => idOf(line?.product_id))
        .filter((id) => ObjectId.isValid(id)),
    ),
  ];

  const products = productIds.length
    ? await Product.query().whereIn('_id', productIds).get().catch(() => [])
    : [];
  const productMap = new Map(products.map((product) => [idOf(product), product]));

  const lines = [];

  for (let index = 0; index < input.length; index += 1) {
    const raw = input[index] || {};
    const productId = idOf(raw.product_id);
    const product = productId ? productMap.get(productId) : null;

    if (productId && !product) {
      throw httpError(
        422,
        `Invoice item ${index + 1} references a product that no longer exists.`,
        'INVOICE_PRODUCT_NOT_FOUND',
        { index, product_id: productId },
      );
    }

    if (product && lower(value(product, 'status', 'draft')) !== 'active') {
      throw httpError(
        422,
        `Invoice item ${index + 1} references a product that is not active.`,
        'INVOICE_PRODUCT_INACTIVE',
        { index, product_id: productId },
      );
    }

    const productCurrency = clean(value(product, 'currency', currency), 8).toUpperCase();
    if (product && productCurrency !== currency && !ALLOW_PRODUCT_CURRENCY_OVERRIDE) {
      throw httpError(
        422,
        `Invoice item ${index + 1} uses ${productCurrency}, but the invoice uses ${currency}.`,
        'INVOICE_PRODUCT_CURRENCY_MISMATCH',
        { index, product_id: productId, product_currency: productCurrency, invoice_currency: currency },
      );
    }

    const productName = clean(raw.product_name || value(product, 'name', ''), 180);
    if (!productName) {
      throw httpError(
        422,
        `Invoice item ${index + 1} needs a name.`,
        'INVOICE_LINE_NAME_REQUIRED',
        { index },
      );
    }

    const quantity = number(raw.quantity, 0);
    const defaultPrice = number(value(product, 'price', 0), 0);
    const unitPrice = raw.unit_price === '' || raw.unit_price == null
      ? defaultPrice
      : number(raw.unit_price, -1);

    if (!(quantity > 0)) {
      throw httpError(
        422,
        `Invoice item ${index + 1} quantity must be greater than zero.`,
        'INVOICE_LINE_QUANTITY_INVALID',
        { index },
      );
    }

    if (unitPrice < 0) {
      throw httpError(
        422,
        `Invoice item ${index + 1} unit price cannot be negative.`,
        'INVOICE_LINE_PRICE_INVALID',
        { index },
      );
    }

    const base = roundMoney(quantity * unitPrice);
    const discountRate = Math.max(0, Math.min(100, number(raw.discount_rate, 0)));
    const taxRate = Math.max(0, Math.min(100, number(raw.tax_rate, 0)));
    const discountAmount = raw.discount_amount !== undefined && raw.discount_amount !== ''
      ? roundMoney(Math.max(0, number(raw.discount_amount, 0)))
      : roundMoney(base * (discountRate / 100));

    if (discountAmount > base) {
      throw httpError(
        422,
        `Invoice item ${index + 1} discount cannot exceed the line subtotal.`,
        'INVOICE_LINE_DISCOUNT_INVALID',
        { index },
      );
    }

    const taxable = roundMoney(Math.max(0, base - discountAmount));
    const taxAmount = raw.tax_amount !== undefined && raw.tax_amount !== ''
      ? roundMoney(Math.max(0, number(raw.tax_amount, 0)))
      : roundMoney(taxable * (taxRate / 100));
    const lineTotal = roundMoney(Math.max(0, taxable + taxAmount));

    lines.push({
      line_id: clean(raw.line_id, 80) || crypto.randomUUID(),
      product_id: product ? objectId(value(product, '_id', null)) : null,
      product_name: productName,
      sku: clean(raw.sku || value(product, 'sku', ''), 80).toUpperCase(),
      description: clean(raw.description || value(product, 'description', ''), 1000),
      unit: clean(raw.unit || 'each', 40).toLowerCase(),
      quantity,
      unit_price: roundMoney(unitPrice),
      discount_rate: discountRate,
      tax_rate: taxRate,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      line_total: lineTotal,
      currency,
      snapshot: product
        ? {
            name: value(product, 'name', ''),
            sku: value(product, 'sku', ''),
            price: number(value(product, 'price', 0), 0),
            currency: value(product, 'currency', currency),
            stock: number(value(product, 'stock', 0), 0),
            captured_at: new Date(),
          }
        : (raw.snapshot || {}),
    });
  }

  return lines;
}

function calculateTotals(lines, payload = {}) {
  const base = lines.reduce(
    (totals, line) => {
      totals.subtotal += number(line.quantity, 0) * number(line.unit_price, 0);
      totals.discount_amount += number(line.discount_amount, 0);
      totals.tax_amount += number(line.tax_amount, 0);
      totals.lines_total += number(line.line_total, 0);
      return totals;
    },
    { subtotal: 0, discount_amount: 0, tax_amount: 0, lines_total: 0 },
  );

  const additionalDiscount = roundMoney(Math.max(0, number(payload.additional_discount_amount, 0)));
  if (additionalDiscount > base.lines_total) {
    throw httpError(
      422,
      'Invoice-level discount cannot exceed the line-item total.',
      'INVOICE_ADDITIONAL_DISCOUNT_INVALID',
    );
  }

  const afterDiscount = roundMoney(base.lines_total - additionalDiscount);
  const additionalTax = roundMoney(Math.max(0, number(payload.additional_tax_amount, 0)));
  const total = roundMoney(afterDiscount + additionalTax);

  return {
    subtotal: roundMoney(base.subtotal),
    discount_amount: roundMoney(base.discount_amount),
    tax_amount: roundMoney(base.tax_amount),
    additional_discount_amount: additionalDiscount,
    additional_tax_amount: additionalTax,
    total,
    balance_due: total,
  };
}

function duplicateKeyError(error) {
  return Number(error?.code) === 11000 || /duplicate key|E11000/i.test(String(error?.message || error));
}

export default class InvoiceCreateService {
  constructor({
    invoices = null,
    preview = null,
    editor = null,
    logger = console,
  } = {}) {
    this.invoices = invoices || new InvoiceService({ logger });
    this.preview = preview || new InvoicePreviewService({ invoices: this.invoices, logger });
    this.editor = editor || new InvoiceEditService({ invoices: this.invoices, preview: this.preview, logger });
    this.logger = logger || console;
  }

  async bootstrap({ actor = null } = {}) {
    const now = new Date();
    const currency = CURRENCIES.has(DEFAULT_CURRENCY) ? DEFAULT_CURRENCY : 'RWF';
    const [products, customers] = await Promise.all([
      this.editor.productCatalog({ limit: Number(process.env.INVOICE_CREATE_PRODUCT_LIMIT || 300) }),
      this.editor.customerCatalog({ limit: Number(process.env.INVOICE_CREATE_CUSTOMER_LIMIT || 250) }),
    ]);

    const acceptedMethods = [
      ...new Set(
        csv(process.env.INVOICE_CREATE_ACCEPTED_METHODS || 'cash,mobile_money,card,bank_transfer'),
      ),
    ];

    return {
      defaults: {
        client_request_id: crypto.randomUUID(),
        invoice_number_hint: InvoiceSequence.hint(),
        issue_date: ymd(now),
        due_date: ymd(addDays(now, DEFAULT_DUE_DAYS)),
        status: 'draft',
        currency,
        client_name: '',
        client_company: '',
        client_email: '',
        client_phone: '',
        client_tax_id: '',
        billing_address: {
          line1: '',
          line2: '',
          city: 'Kigali',
          state: '',
          postal_code: '',
          country: 'Rwanda',
        },
        line_items: [
          {
            line_id: crypto.randomUUID(),
            product_id: '',
            product_name: '',
            sku: '',
            description: '',
            unit: 'each',
            quantity: 1,
            unit_price: 0,
            discount_rate: 0,
            tax_rate: 0,
          },
        ],
        additional_discount_amount: 0,
        additional_tax_amount: 0,
        purchase_order_number: '',
        payment_terms_days: DEFAULT_DUE_DAYS,
        accepted_payment_methods: acceptedMethods,
        show_payment_terms: true,
        show_client_notes: true,
        show_payment_stub: true,
        notes: '',
        terms: clean(process.env.INVOICE_DEFAULT_TERMS || '', 4000),
      },
      products,
      product_catalog: products,
      customers,
      customer_catalog: customers,
      company: companySnapshot(),
      currencies: [...CURRENCIES],
      units: [...UNITS],
      config: {
        max_lines: MAX_LINES,
        default_due_days: DEFAULT_DUE_DAYS,
        allow_custom_number: ALLOW_CUSTOM_NUMBER,
        default_currency: currency,
        actor_id: idOf(actor),
      },
      urls: {
        store: '/admin/invoices',
        products: '/admin/invoices/catalog/products',
        customers: '/admin/invoices/catalog/customers',
        list: '/app-invoice-list',
      },
    };
  }

  async findByClientRequestId(key) {
    const idempotencyKey = clean(key, 240);
    if (!idempotencyKey) return null;
    return Invoice.active().where('client_request_id', idempotencyKey).first();
  }

  async create(payload = {}, { actor = null, req = null } = {}) {
    const action = normalizeAction(payload);
    const clientRequestId = clean(payload.client_request_id || payload.idempotency_key, 240) || crypto.randomUUID();
    const existing = await this.findByClientRequestId(clientRequestId);

    if (existing) {
      return {
        invoice: existing,
        action,
        duplicate: true,
        row: this.invoices.row(existing),
      };
    }

    const actorId = idOf(actor);
    const currency = clean(payload.currency || DEFAULT_CURRENCY, 8).toUpperCase();
    if (!CURRENCIES.has(currency)) {
      throw httpError(422, 'Unsupported invoice currency.', 'INVOICE_CURRENCY_INVALID');
    }

    const issueDate = asDate(payload.issue_date, new Date());
    const dueDate = asDate(payload.due_date, addDays(issueDate, DEFAULT_DUE_DAYS));
    if (!issueDate) throw httpError(422, 'Issue date is invalid.', 'INVOICE_ISSUE_DATE_INVALID');
    if (dueDate && dueDate.getTime() < issueDate.getTime()) {
      throw httpError(422, 'Due date cannot be before the issue date.', 'INVOICE_DUE_DATE_INVALID');
    }

    const clientName = clean(payload.client_name, 180) || 'Walk-in customer';
    const emailRaw = clean(payload.client_email, 190);
    const clientEmail = emailRaw ? safeEmail(emailRaw) : '';
    if (emailRaw && !clientEmail) {
      throw httpError(422, 'Enter a valid client email address.', 'INVOICE_CLIENT_EMAIL_INVALID');
    }
    if (action === 'send' && !clientEmail) {
      throw httpError(422, 'A client email address is required to create and send the invoice.', 'INVOICE_RECIPIENT_REQUIRED');
    }

    const clientPhone = safePhone(payload.client_phone);
    const lines = await hydrateLines(payload.line_items, currency);
    const totals = calculateTotals(lines, payload);
    if (!(totals.total > 0) && action !== 'draft') {
      throw httpError(422, 'An issued invoice must have a total greater than zero.', 'INVOICE_TOTAL_REQUIRED');
    }

    let invoiceNumber = '';
    if (ALLOW_CUSTOM_NUMBER && clean(payload.invoice_number, 96)) {
      invoiceNumber = clean(payload.invoice_number, 96).toUpperCase();
      const duplicate = await Invoice.byNumber(invoiceNumber);
      if (duplicate) throw httpError(409, 'That invoice number is already in use.', 'INVOICE_NUMBER_EXISTS');
    } else {
      invoiceNumber = await InvoiceSequence.next({ year: issueDate.getFullYear() });
    }

    const status = action === 'draft' ? 'draft' : 'issued';
    const acceptedMethods = [
      ...new Set(csv(payload.accepted_payment_methods)),
    ].slice(0, 20);

    const document = {
      invoice_number: invoiceNumber,
      source: 'manual',
      client_request_id: clientRequestId,
      creation_action: action,
      sequence_key: `${process.env.INVOICE_NUMBER_PREFIX || 'MAV-INV'}:${process.env.INVOICE_NUMBER_INCLUDE_YEAR === 'false' ? 'global' : issueDate.getFullYear()}`.toLowerCase(),
      order_id: null,
      order_number: '',
      client_id: clean(payload.client_id, 120),
      client_key: clientKey({ email: clientEmail, phone: clientPhone, name: clientName }),
      client_name: clientName,
      client_company: clean(payload.client_company, 180),
      client_tax_id: clean(payload.client_tax_id, 80).toUpperCase(),
      client_email: clientEmail,
      client_phone: clientPhone,
      billing_address: normalizeAddress(payload.billing_address),
      currency,
      line_items: lines,
      ...totals,
      amount_paid: 0,
      payment_status: 'unpaid',
      delivery_status: 'not_sent',
      status,
      issue_date: issueDate,
      due_date: dueDate,
      sent_at: null,
      viewed_at: null,
      paid_at: null,
      voided_at: null,
      payments: [],
      terms: clean(payload.terms, 4000),
      notes: clean(payload.notes, 4000),
      purchase_order_number: clean(payload.purchase_order_number, 120).toUpperCase(),
      payment_terms_days: Math.max(0, Math.min(3650, Math.trunc(number(payload.payment_terms_days, DEFAULT_DUE_DAYS)))),
      salesperson: clean(payload.salesperson || value(actor, 'name', value(actor, 'email', '')), 180),
      payment_method: clean(payload.payment_method, 40).toLowerCase(),
      accepted_payment_methods: acceptedMethods,
      show_payment_terms: bool(payload.show_payment_terms, true),
      show_client_notes: bool(payload.show_client_notes, true),
      show_payment_stub: bool(payload.show_payment_stub, true),
      company_snapshot: companySnapshot(),
      created_by: actorId,
      updated_by: actorId,
      version: 1,
      edit_count: 0,
      last_edited_at: null,
      last_edited_by: '',
      revision_reason: '',
      archived_at: null,
      archived_by: '',
      metadata: {
        create_source: clean(payload.create_source || 'invoice_add_page', 80),
        created_action: action,
        client_request_id: clientRequestId,
        browser_created_at: asDate(payload.client_created_at, null),
        ...(payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}),
      },
    };

    let invoice;

    try {
      invoice = await Invoice.create(document);
    } catch (error) {
      if (duplicateKeyError(error)) {
        const duplicate = await this.findByClientRequestId(clientRequestId);
        if (duplicate) {
          return {
            invoice: duplicate,
            action,
            duplicate: true,
            row: this.invoices.row(duplicate),
          };
        }
      }
      throw error;
    }

    const meta = requestMeta(req);
    const after = plain(invoice);

    await InvoiceActivityLog.create({
      invoice_id: value(invoice, '_id', null),
      invoice_number: invoiceNumber,
      actor_id: actorId,
      action: 'invoice.created',
      before: null,
      after,
      details: {
        action,
        line_count: lines.length,
        total: totals.total,
        currency,
        client_request_id: clientRequestId,
      },
      ...meta,
    }).catch((error) => {
      this.logger?.warn?.('[InvoiceCreateService] Could not write activity log:', error?.message || error);
    });

    try {
      const app = req?.app || req?.raw?.app || null;
      const events = app?.resolve?.('events') || app?.container?.resolve?.('events');
      await Promise.resolve(events?.dispatch?.('invoice:created', {
        invoice_id: idOf(invoice),
        invoice_number: invoiceNumber,
        actor_id: actorId,
        action,
        total: totals.total,
        currency,
      }));
    } catch {}

    return {
      invoice,
      action,
      duplicate: false,
      row: this.invoices.row(invoice),
    };
  }
}

export {
  calculateTotals as calculateNewInvoiceTotals,
  hydrateLines as hydrateNewInvoiceLines,
};
