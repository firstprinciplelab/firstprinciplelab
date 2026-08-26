'use strict';

import { pick, numericPattern, syntheticId } from './helpers.js';

const TRANSACTION_TYPES = Object.freeze(['authorization', 'capture', 'refund', 'credit', 'debit', 'transfer']);

export function createFinanceDomain(faker) {
  const api = {
    amount(options = {}, maybeMax = undefined, maybeDecimals = 2) {
      if (typeof options === 'number') {
        return faker.random.float(options, maybeMax ?? 1_000, maybeDecimals);
      }
      return faker.random.float(options.min ?? 1, options.max ?? 1_000, options.decimals ?? 2);
    },
    transactionAmount(min = 1, max = 1_000, decimals = 2) { return api.amount({ min, max, decimals }); },
    currency() { return pick(faker, 'currencies'); },
    currencyCode() { return api.currency().code; },
    currencySymbol() { return api.currency().symbol; },
    transactionType() { return faker.random.choice(TRANSACTION_TYPES); },
    transactionId() { return syntheticId('txn_test', faker.uuid()); },
    accountNumber(options = {}) {
      const digits = numericPattern(faker, '#'.repeat(options.length ?? 10));
      return faker.options.safety.syntheticMarkers === false ? digits : `TEST-${digits}`;
    },
    bankAccount(options = {}) { return api.accountNumber(options); },
    testCard(options = {}) {
      const brand = options.brand || faker.random.choice(['visa-test', 'mastercard-test', 'amex-test']);
      const groups = brand === 'amex-test' ? ['0000', '000000', '00000'] : ['0000', '0000', '0000', '0000'];
      const number = groups.join(' ');
      return {
        brand,
        number: faker.options.safety.syntheticMarkers === false ? number : `TEST ${number}`,
        last4: '0000',
        expMonth: faker.random.int(1, 13),
        expYear: faker.now().getFullYear() + faker.random.int(1, 8),
        cvc: brand === 'amex-test' ? '0000' : '000',
        synthetic: true,
      };
    },
    creditCard(options = {}) { return api.testCard(options).number; },
    creditCardNumber(options = {}) { return api.creditCard(options); },
    stockSymbol() { return faker.random.string(faker.random.int(3, 5), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'); },
    money(options = {}) {
      const currency = options.currency || api.currency();
      return {
        amount: api.amount(options),
        currency: currency.code || currency,
        symbol: currency.symbol || null,
      };
    },
    invoice(options = {}) {
      const subtotal = options.subtotal ?? api.amount({ min: 10, max: 5_000 });
      const taxRate = options.taxRate ?? faker.random.float(0, 0.25, 4);
      const tax = Math.round(subtotal * taxRate * 100) / 100;
      const total = Math.round((subtotal + tax) * 100) / 100;
      return {
        id: options.id || syntheticId('inv_test', faker.uuid()),
        subtotal,
        taxRate,
        tax,
        total,
        currency: options.currency || api.currencyCode(),
        issuedAt: options.issuedAt || faker.date.recent(30),
        dueAt: options.dueAt || faker.date.soon(30),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createFinanceDomain;
