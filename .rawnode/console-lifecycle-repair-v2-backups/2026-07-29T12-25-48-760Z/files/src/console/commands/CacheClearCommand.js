'use strict';

// src/console/commands/CacheClearCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, ensureBooted } from './LiveCommandSupport.js';

async function clearOne(cache) {
  if (!cache) return { ok: false, reason: 'missing' };
  if (typeof cache.clear === 'function') return { ok: true, result: await cache.clear() };
  if (typeof cache.flush === 'function') return { ok: true, result: await cache.flush() };
  if (typeof cache.reset === 'function') return { ok: true, result: await cache.reset() };
  if (cache.store && typeof cache.store.clear === 'function') return { ok: true, result: cache.store.clear() };
  return { ok: false, reason: 'unsupported' };
}

export class CacheClearCommand extends Command {
  signature = 'cache:clear {store}';
  aliases = ['clear:cache'];
  description = 'Clear RawNode cache store(s) using the cache manager/facade.';

  async handle() {
    const flags = parseFlags();
    await ensureBooted(this.app);
    const store = String(this.argument('store') || '').trim();
    const cache = safeResolve(this.app, store ? `cache.${store}` : 'cache') || safeResolve(this.app, 'cache.manager');
    const result = await clearOne(cache);
    result.store = store || 'default';

    if (flagOn(flags, 'json')) return result;
    result.ok ? this.success(`Cache cleared: ${result.store}`) : this.warning(`Cache not cleared: ${result.reason}`);
    return result;
  }
}

export default CacheClearCommand;
