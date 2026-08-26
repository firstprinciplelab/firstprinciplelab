'use strict';
export default class HandlePhoneDeliveryFailure {
  static event = 'phone:failed';
  constructor(app) { this.app = app; }
  async handle(event) { this.app.resolve('logger')?.warning?.('Phone delivery failed', { messageId: event.messageId, provider: event.provider, code: event.error?.code }); }
}
