// scripts/make-admin.js

import { Application } from '../src/foundation/Application.js';
import { User } from '../app/Models/User.js';

const email = process.argv[2];

if (!email) {
  console.error('Usage: node scripts/make-admin.js you@example.com');
  process.exit(1);
}

const app = new Application(process.cwd());

await app.boot();
await app.mongo().ready();

try {
  const access = app.resolve('access');
  const user = await User.byEmail(email);

  if (!user) {
    throw new Error(`User not found: ${email}`);
  }

  user
    .set('role', 'admin')
    .set('status', 'active');

  if (!user.get('email_verified_at')) {
    user.set('email_verified_at', new Date());
  }

  await user.save();

  await access.syncRoles(user, ['admin'], { guard: 'web' });

  console.log(JSON.stringify({
    ok: true,
    email,
    user_id: String(user.get('_id')),
    role: 'admin',
    access_synced: true,
  }, null, 2));
} finally {
  await app.shutdown?.();
}