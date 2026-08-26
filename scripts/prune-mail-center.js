// scripts/prune-mail-center.js

import { Application } from '../src/foundation/Application.js';
import MailAttachment from '../app/Models/MailAttachment.js';
import MailMailboxItem from '../app/Models/MailMailboxItem.js';

const app = new Application(process.cwd());
await app.boot();

const days = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 1 ? value : fallback;
};

const dateBefore = (count) => new Date(Date.now() - count * 86_400_000);

try {
  await app.mongo?.().ready?.();
  const uploads = app.resolve('mail.uploads');
  const orphanCutoff = dateBefore(days('MAIL_ORPHAN_ATTACHMENT_RETENTION_DAYS', 2));
  const trashCutoff = dateBefore(days('MAIL_TRASH_RETENTION_DAYS', 30));

  const orphanAttachments = await MailAttachment.query()
    .whereNull('message_id')
    .where('createdAt', '<', orphanCutoff)
    .take(5000)
    .get();

  let attachmentsPruned = 0;
  for (const attachment of orphanAttachments) {
    await uploads.delete(attachment);
    await attachment.forceDelete?.();
    attachmentsPruned += 1;
    if ((attachmentsPruned & 31) === 0) await new Promise((resolve) => setImmediate(resolve));
  }

  const trashItems = await MailMailboxItem.query()
    .where('folder', 'trash')
    .where('trashed_at', '<', trashCutoff)
    .take(10_000)
    .get();

  let mailboxItemsPruned = 0;
  for (const item of trashItems) {
    await item.forceDelete();
    mailboxItemsPruned += 1;
    if ((mailboxItemsPruned & 63) === 0) await new Promise((resolve) => setImmediate(resolve));
  }

  console.log(JSON.stringify({
    ok: true,
    orphan_attachment_cutoff: orphanCutoff.toISOString(),
    trash_cutoff: trashCutoff.toISOString(),
    attachments_pruned: attachmentsPruned,
    mailbox_items_pruned: mailboxItemsPruned,
  }, null, 2));
} finally {
  await app.shutdown?.();
}
