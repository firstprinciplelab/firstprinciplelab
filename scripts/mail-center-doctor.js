// scripts/mail-center-doctor.js

import { Application } from '../src/foundation/Application.js';
import MailThread from '../app/Models/MailThread.js';
import MailMessage from '../app/Models/MailMessage.js';
import MailMailboxItem from '../app/Models/MailMailboxItem.js';
import MailAttachment from '../app/Models/MailAttachment.js';
import MailAlias from '../app/Models/MailAlias.js';

const app = new Application(process.cwd());
await app.boot();

try {
  await app.mongo?.().ready?.();
  const center = app.resolve('mail.center');
  const report = {
    ok: true,
    health: center.health(),
    collections: {
      threads: await MailThread.query().count(),
      messages: await MailMessage.query().count(),
      mailbox_items: await MailMailboxItem.query().count(),
      attachments: await MailAttachment.query().count(),
      aliases: await MailAlias.query().count(),
    },
    configuration: {
      enabled: process.env.MAIL_CENTER_ENABLED !== 'false',
      provider: process.env.MAIL_PROVIDER || process.env.MAIL_DEFAULT_PROVIDER || '',
      from_address_present: Boolean(process.env.MAIL_FROM_ADDRESS),
      attachment_disk: process.env.MAIL_ATTACHMENT_DISK || 'private',
      realtime: process.env.MAIL_REALTIME !== 'false',
      signing_key_present: Boolean(process.env.MAILGUN_SIGNING_KEY || process.env.MG_SIGNING_KEY),
    },
    warnings: [],
  };

  if (!report.configuration.from_address_present) report.warnings.push('MAIL_FROM_ADDRESS is missing.');
  if (!report.configuration.signing_key_present) report.warnings.push('Mailgun inbound/event webhooks will fail without MAILGUN_SIGNING_KEY.');
  if (report.health?.mail?.status === 'error') report.warnings.push('RawNode Mail provider health reports an error.');
  report.ok = report.warnings.length === 0;

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} finally {
  await app.shutdown?.();
}
