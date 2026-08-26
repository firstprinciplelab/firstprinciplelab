'use strict';

// src/console/commands/LiveFlushCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, resolveLive } from './LiveCommandSupport.js';

export class LiveFlushCommand extends Command {
  signature = 'live:flush {key}';
  description = 'Destroy one Live persistent state key, or all in-memory Live state with --all.';

  async handle() {
    const flags = parseFlags();
    await resolveLive(this.app);
    const store = safeResolve(this.app, 'live.state');
    if (!store) throw new Error('live.state is not resolvable.');

    const key = String(this.argument('key') || '').trim();
    const all = flagOn(flags, 'all');

    let result;
    if (all) {
      if (store.records && typeof store.records.clear === 'function') {
        const count = store.records.size || 0;
        store.records.clear();
        result = { ok: true, flushed: count, mode: 'memory-all' };
      } else {
        throw new Error('Refusing to flush all Live state for this driver. Pass an explicit key.');
      }
    } else {
      if (!key) throw new Error('Usage: raw live:flush {key} OR raw live:flush --all for memory driver');
      const ok = typeof store.destroy === 'function' ? await store.destroy(key) : false;
      result = { ok: !!ok, key };
    }

    if (flagOn(flags, 'json')) return result;
    result.ok ? this.success(`Live state flushed${key ? `: ${key}` : ''}`) : this.warning('No Live state entry was removed.');
    return result;
  }
}

export default LiveFlushCommand;
