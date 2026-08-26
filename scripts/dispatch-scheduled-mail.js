// scripts/dispatch-scheduled-mail.js

import { Application } from '../src/foundation/Application.js';

const app = new Application(process.cwd());
await app.boot();

try {
  await app.mongo?.().ready?.();
  const dispatch = app.resolve('mail.dispatch');
  const results = await dispatch.dispatchDue({ limit: Number(process.env.MAIL_SCHEDULE_BATCH || 100) });
  const summary = {
    ok: results.every((row) => row.ok),
    processed: results.length,
    sent: results.filter((row) => row.ok).length,
    failed: results.filter((row) => !row.ok).length,
    results,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.ok) process.exitCode = 1;
} finally {
  await app.shutdown?.();
}
