'use strict';

export default class SupportKeywordHandler {
  static keyword = 'SUPPORT';
  constructor(app) { this.app = app; }
  async handle(message, context = {}) {
    return { handled: true, reply: 'We received your message. A team member will respond shortly.', messageId: message?.id || null };
  }
}
