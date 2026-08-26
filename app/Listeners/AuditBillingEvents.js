'use strict';

export default class AuditBillingEvents {
  constructor(app) {
    this.app = app;
    this.logger = app?.resolve?.('logger') || console;
  }

  // Called because config uses "@...@onPaid"
  onPaid(eventOrOrder) {
    const order = eventOrOrder?.order || eventOrOrder;
    const id = order?.id ?? order?._id ?? null;

    this.logger.info('[Billing] order paid', { id });
  }
}
