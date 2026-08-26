'use strict';

import { PaymentValidationError } from '../errors/PaymentError.mjs';

const EXPONENTS = Object.freeze({
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, JPY: 0, KMF: 0, KRW: 0, MGA: 0,
  PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
  CLF: 4,
});

export class Money {
  constructor(amountMinor, currency, options = {}) {
    const amount = typeof amountMinor === 'bigint' ? amountMinor : Number(amountMinor);
    if (typeof amount !== 'bigint' && !Number.isSafeInteger(amount)) {
      throw new PaymentValidationError('Money amount must be a safe integer or bigint in minor units.', {
        issues: [{ path: 'amount', code: 'unsafe_integer' }],
      });
    }

    const normalizedCurrency = String(currency || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      throw new PaymentValidationError('Money currency must be a three-letter currency code.', {
        issues: [{ path: 'currency', code: 'invalid_currency' }],
      });
    }

    this.amountMinor = amount;
    this.currency = normalizedCurrency;
    this.exponent = Number.isInteger(options.exponent)
      ? options.exponent
      : (EXPONENTS[normalizedCurrency] ?? 2);
    Object.freeze(this);
  }

  static of(amountMinor, currency, options) {
    return new Money(amountMinor, currency, options);
  }

  static from(value, currency) {
    if (value instanceof Money) return value;
    if (value && typeof value === 'object') {
      return new Money(value.amountMinor ?? value.amount ?? value.value, value.currency ?? currency, value);
    }
    return new Money(value, currency);
  }

  static usd(amountMinor) { return new Money(amountMinor, 'USD'); }
  static eur(amountMinor) { return new Money(amountMinor, 'EUR'); }
  static gbp(amountMinor) { return new Money(amountMinor, 'GBP'); }

  add(other) {
    const money = Money.from(other);
    this.assertSameCurrency(money);
    return new Money(addAmounts(this.amountMinor, money.amountMinor), this.currency, { exponent: this.exponent });
  }

  subtract(other) {
    const money = Money.from(other);
    this.assertSameCurrency(money);
    return new Money(subtractAmounts(this.amountMinor, money.amountMinor), this.currency, { exponent: this.exponent });
  }

  negate() {
    return new Money(typeof this.amountMinor === 'bigint' ? -this.amountMinor : -this.amountMinor, this.currency, { exponent: this.exponent });
  }

  isPositive() {
    return this.amountMinor > 0;
  }

  equals(other) {
    const money = Money.from(other);
    return this.currency === money.currency && BigInt(this.amountMinor) === BigInt(money.amountMinor);
  }

  assertSameCurrency(other) {
    if (this.currency !== other.currency) {
      throw new PaymentValidationError(`Currency mismatch: ${this.currency} and ${other.currency}.`);
    }
  }

  toMinorNumber() {
    const value = Number(this.amountMinor);
    if (!Number.isSafeInteger(value)) throw new PaymentValidationError('Money amount exceeds JavaScript safe integer range.');
    return value;
  }

  toMajorString() {
    const amount = BigInt(this.amountMinor);
    const negative = amount < 0n;
    const absolute = negative ? -amount : amount;
    const base = 10n ** BigInt(this.exponent);
    const whole = absolute / base;
    if (this.exponent === 0) return `${negative ? '-' : ''}${whole}`;
    const fraction = String(absolute % base).padStart(this.exponent, '0');
    return `${negative ? '-' : ''}${whole}.${fraction}`;
  }

  toMajorNumber() {
    return Number(this.toMajorString());
  }

  format(locale = 'en-US', options = {}) {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: this.currency,
      ...options,
    }).format(this.toMajorNumber());
  }

  toJSON() {
    return {
      amountMinor: typeof this.amountMinor === 'bigint' ? this.amountMinor.toString() : this.amountMinor,
      currency: this.currency,
      exponent: this.exponent,
    };
  }
}

function addAmounts(a, b) {
  if (typeof a === 'bigint' || typeof b === 'bigint') return BigInt(a) + BigInt(b);
  const result = a + b;
  if (!Number.isSafeInteger(result)) return BigInt(a) + BigInt(b);
  return result;
}

function subtractAmounts(a, b) {
  if (typeof a === 'bigint' || typeof b === 'bigint') return BigInt(a) - BigInt(b);
  const result = a - b;
  if (!Number.isSafeInteger(result)) return BigInt(a) - BigInt(b);
  return result;
}

export default Money;
