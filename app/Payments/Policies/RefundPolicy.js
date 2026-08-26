'use strict';

export default class RefundPolicy {
  constructor(app) { this.app = app; }
  refund(actor, transaction, amount) {
    return actor?.permissions?.includes?.('payments.refund') === true
      && Number.isSafeInteger(amount)
      && amount > 0
      && amount <= Number(transaction?.capturedAmount ?? transaction?.amount ?? 0);
  }
}
