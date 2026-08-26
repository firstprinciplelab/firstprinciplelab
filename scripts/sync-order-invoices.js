// scripts/sync-order-invoices.js

import { dotenv } from '#dotenv';
dotenv.cascadeConfigSync();

import { Application } from '../src/foundation/Application.js';
import InvoiceService from '../app/Services/Invoice/InvoiceService.js';

function arg(name, fallback = '') {
  const prefix = `--${name}=`;
  const item = process.argv.find((entry) => entry.startsWith(prefix));
  return item ? item.slice(prefix.length) : fallback;
}

const limit = Math.max(1, Math.min(100000, Number(arg('limit', '10000')) || 10000));
const app = new Application(process.cwd());

await app.boot();
await app.mongo?.().ready?.();

try {
  const service = new InvoiceService({
    logger: app.resolve?.('logger') || console,
  });

  const result = await service.syncRecentOrders({
    limit,
    actorId: 'system:invoice-sync',
  });

  console.log(JSON.stringify({ ok: result.failed === 0, ...result }, null, 2));
  if (result.failed > 0) process.exitCode = 1;
} finally {
  await app.shutdown?.();
}
