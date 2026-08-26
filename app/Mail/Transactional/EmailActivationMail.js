'use strict';

import MailStudio from '#mail/studio/index.js';

const { Mailable, MailEnvelope, MailContent, MailVariableContract } = MailStudio;

export default class EmailActivationMail extends Mailable {
  static category = 'transactional';
  static queued = false;

  envelope() {
    return MailEnvelope.create({
      subject: 'Email Activation',
      to: this.data.to || null,
      idempotencyKey: this.data.idempotencyKey || null,
    });
  }

  content() {
    return MailContent.create({
      view: 'mail::email-activation.html',
      data: this.data,
    });
  }

  variables() {
    return MailVariableContract.create({
      'to': MailVariableContract.optional('email'),
      'user.name': MailVariableContract.required('string', { max: 200 }),
      'actionUrl': MailVariableContract.optional('url'),
    });
  }

  metadata() {
    return { category: this.category() };
  }
}
