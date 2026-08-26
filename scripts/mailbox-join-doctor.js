// scripts/mailbox-join-doctor.js
import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import { Application } from '../src/foundation/Application.js';
import MailMailboxItem from '../app/Models/MailMailboxItem.js';
import MailMessage from '../app/Models/MailMessage.js';
import { idOf, value } from '../app/Services/Mail/MailSupport.js';

const email = String(process.argv[2] || '').trim().toLowerCase();

if (!email) {
  console.error('Usage: node scripts/mailbox-join-doctor.js user@example.com');
  process.exit(1);
}

const app = new Application(process.cwd());
await app.boot();
await app.mongo?.().ready?.();

try {
  const { User } = await import('../app/Models/User.js');
  const user = await User.byEmail(email);

  if (!user) throw new Error(`User not found: ${email}`);

  const userId = idOf(user);
  const items = await MailMailboxItem.forUser(userId).get();
  const ids = [...new Set(
    items
      .map((item) => idOf(value(item, 'message_id', null)))
      .filter(Boolean),
  )];

  const messages = ids.length
    ? await MailMessage.query().whereIn('_id', ids).get()
    : [];

  const found = new Set(messages.map(idOf));
  const orphaned = ids.filter((id) => !found.has(id));

  console.log(JSON.stringify({
    ok: orphaned.length === 0,
    email,
    user_id: userId,
    mailbox_items: items.length,
    distinct_message_ids: ids.length,
    joined_messages: messages.length,
    orphaned_message_ids: orphaned,
  }, null, 2));
} finally {
  await app.shutdown?.();
}