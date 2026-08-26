// app/Models/InvoiceSequence.js

import { Model } from '#rawmongo';

const InvoiceSequenceSchema = Object.freeze({
  key: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 160,
  },
  prefix: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    maxlength: 40,
  },
  year: {
    type: Number,
    required: true,
    min: 2000,
    max: 9999,
  },
  value: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },
  last_invoice_number: {
    type: String,
    trim: true,
    uppercase: true,
    default: '',
    maxlength: 96,
  },
  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class InvoiceSequence extends Model {
  static schema = InvoiceSequenceSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'invoice_sequences';
  }

  /**
   * Atomically reserve the next invoice number.
   *
   * Format: PREFIX-YEAR-000001
   */
  static async next({
    prefix = process.env.INVOICE_NUMBER_PREFIX || 'MAV-INV',
    year = new Date().getFullYear(),
    pad = Number(process.env.INVOICE_NUMBER_PAD || 6),
    includeYear = process.env.INVOICE_NUMBER_INCLUDE_YEAR !== 'false',
  } = {}) {
    const safePrefix = String(prefix || 'MAV-INV')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'MAV-INV';

    const safeYear = Number.isInteger(Number(year)) ? Number(year) : new Date().getFullYear();
    const safePad = Math.max(3, Math.min(12, Math.trunc(Number(pad) || 6)));
    const key = `${safePrefix}:${includeYear ? safeYear : 'global'}`.toLowerCase();
    const now = new Date();

    const document = await this.findOneAndUpdate(
      { key },
      {
        $setOnInsert: {
          key,
          prefix: safePrefix,
          year: safeYear,
          createdAt: now,
          metadata: {},
        },
        $inc: { value: 1 },
        $set: { updatedAt: now },
      },
      {
        upsert: true,
        returnDocument: 'after',
      },
    );

    const value = Number(document?.value || 0);
    if (!Number.isInteger(value) || value < 1) {
      const error = new Error('Could not reserve the next invoice number.');
      error.code = 'INVOICE_SEQUENCE_FAILED';
      error.statusCode = 503;
      throw error;
    }

    const sequence = String(value).padStart(safePad, '0');
    const invoiceNumber = includeYear
      ? `${safePrefix}-${safeYear}-${sequence}`
      : `${safePrefix}-${sequence}`;

    // Diagnostic only; invoice number uniqueness is enforced on invoices.
    await this.updateOne(
      { key },
      { $set: { last_invoice_number: invoiceNumber, updatedAt: new Date() } },
    ).catch(() => {});

    return invoiceNumber;
  }

  static hint({
    prefix = process.env.INVOICE_NUMBER_PREFIX || 'MAV-INV',
    year = new Date().getFullYear(),
    pad = Number(process.env.INVOICE_NUMBER_PAD || 6),
    includeYear = process.env.INVOICE_NUMBER_INCLUDE_YEAR !== 'false',
  } = {}) {
    const safePrefix = String(prefix || 'MAV-INV').trim().toUpperCase() || 'MAV-INV';
    const safePad = Math.max(3, Math.min(12, Math.trunc(Number(pad) || 6)));
    return includeYear
      ? `${safePrefix}-${year}-${'#'.repeat(safePad)}`
      : `${safePrefix}-${'#'.repeat(safePad)}`;
  }
}

Model.register(InvoiceSequence);
export default InvoiceSequence;
