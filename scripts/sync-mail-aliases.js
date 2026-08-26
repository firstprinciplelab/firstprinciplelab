// scripts/sync-mail-aliases.js

import { Application } from '../src/foundation/Application.js';
import { User } from '../app/Models/User.js';

const app = new Application(process.cwd());
await app.boot();

try {
  await app.mongo?.().ready?.();
  const mailbox = app.resolve('mail.mailbox');
  const users = await User.query().where('status', 'active').get();
  let synced = 0;
  for (const user of users) {
    await mailbox.ensureMailbox(user);
    synced += 1;
    if ((synced & 31) === 0) await new Promise((resolve) => setImmediate(resolve));
  }
  console.log(JSON.stringify({ ok: true, synced }, null, 2));
} finally {
  await app.shutdown?.();
}
