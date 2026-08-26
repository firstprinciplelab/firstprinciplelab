'use strict';
export default class SubscriptionKeywordHandler {
  static keyword = 'START';
  async handle(message) {
    return { handled: true, messageId: message?.id || null, reply: 'You are subscribed to transactional updates.' };
  }
}
