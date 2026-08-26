'use strict';
export default class UnknownKeywordHandler {
  static keyword = 'UNKNOWN';
  async handle(message) {
    return { handled: true, messageId: message?.id || null, reply: 'We could not match that keyword. Reply HELP.' };
  }
}
