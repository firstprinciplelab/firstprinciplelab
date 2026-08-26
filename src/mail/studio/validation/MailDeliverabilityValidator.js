'use strict';

const MailLintReport = require('./MailLintReport');
const { array, extractAddress, validateEmail } = require('../support');

class MailDeliverabilityValidator {
  constructor(options = {}) {
    this.maxAttachments = Number.isSafeInteger(options.maxAttachments) ? options.maxAttachments : 10;
    this.maxAttachmentBytes = Number.isSafeInteger(options.maxAttachmentBytes) ? options.maxAttachmentBytes : 15 * 1024 * 1024;
    this.maxMessageBytes = Number.isSafeInteger(options.maxMessageBytes) ? options.maxMessageBytes : 25 * 1024 * 1024;
  }

  validate(rendered, options = {}) {
    const report = new MailLintReport({ mailable: rendered?.mailable || options.mailable });
    const message = typeof rendered?.toMessage === 'function' ? rendered.toMessage() : (rendered || {});
    const category = String(message.category || rendered?.category || 'transactional').toLowerCase();
    const recipients = [...array(message.to), ...array(message.cc), ...array(message.bcc)];

    if (!message.from || !validateEmail(message.from)) report.error('MAIL_FROM_INVALID', 'A valid From address is required.');
    if (!recipients.length) report.warn('MAIL_RECIPIENT_MISSING', 'No recipient is present in this render.');
    for (const recipient of recipients) {
      if (!validateEmail(recipient)) report.error('MAIL_RECIPIENT_INVALID', `Invalid recipient: ${extractAddress(recipient) || '[empty]'}`);
    }

    const attachments = array(message.attachments);
    if (attachments.length > this.maxAttachments) {
      report.error('MAIL_ATTACHMENT_COUNT', `Attachment count exceeds ${this.maxAttachments}.`, { count: attachments.length });
    }
    let attachmentBytes = 0;
    for (const attachment of attachments) {
      const bytes = Number(attachment?.bytes ?? attachment?.size ?? attachment?.content?.byteLength ?? 0) || 0;
      attachmentBytes += bytes;
      if (bytes > this.maxAttachmentBytes) report.error('MAIL_ATTACHMENT_TOO_LARGE', `Attachment [${attachment?.filename || attachment?.name || 'attachment'}] exceeds ${this.maxAttachmentBytes} bytes.`);
      if (!attachment?.filename && !attachment?.name) report.warn('MAIL_ATTACHMENT_NAME_MISSING', 'Attachment does not declare a filename.');
    }

    const approximateBytes = Buffer.byteLength(String(message.html || '')) + Buffer.byteLength(String(message.text || '')) + attachmentBytes;
    if (approximateBytes > this.maxMessageBytes) report.error('MAIL_MESSAGE_TOO_LARGE', `Approximate message size exceeds ${this.maxMessageBytes} bytes.`);

    const unsubscribe = message.listUnsubscribe || message.list?.unsubscribeUrl || message.list?.unsubscribeMailto;
    if (category === 'marketing' && !unsubscribe) report.error('MAIL_UNSUBSCRIBE_REQUIRED', 'Marketing mail requires List-Unsubscribe information.');
    const tracking = message.tracking || {};
    if (category === 'security' && (tracking.click === true || tracking.open === true)) {
      report.error('MAIL_SECURITY_TRACKING_FORBIDDEN', 'Security mail must not enable open or click tracking by default.');
    }
    if (category === 'security' && !message.expiresAt) report.warn('MAIL_SECURITY_EXPIRY_MISSING', 'Security mail should declare an expiration time.');
    if ((category === 'digest' || category === 'transactional') && !message.idempotencyKey) {
      report.warn('MAIL_IDEMPOTENCY_MISSING', `${category} mail should declare an idempotency key.`);
    }

    report.metrics = { recipientCount: recipients.length, attachmentCount: attachments.length, attachmentBytes, approximateBytes, category };
    return report;
  }
}

module.exports = MailDeliverabilityValidator;
module.exports.MailDeliverabilityValidator = MailDeliverabilityValidator;
