'use strict';

export default class OrderPaymentPolicy {
  constructor(app) { this.app = app; }

  execute(actor) {
    return actor?.permissions?.includes?.('payments.execute') === true;
  }

  refund(actor, transaction, amount) {
    return actor?.permissions?.includes?.('payments.refund') === true
      && Number.isSafeInteger(amount)
      && amount <= Number(transaction?.amount || 0);
  }

  capture(actor) {
    return actor?.permissions?.includes?.('payments.capture') === true;
  }
}
