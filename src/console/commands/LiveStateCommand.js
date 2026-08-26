'use strict';

// src/console/commands/LiveStateCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, resolveLive } from './LiveCommandSupport.js';

export class LiveStateCommand extends Command {
  signature = 'live:state {key}';
  description = 'Inspect a Live persistent state record by key.';

  async handle() {
    const flags = parseFlags();
    await resolveLive(this.app);
    const key = String(this.argument('key') || '').trim();
    const store = safeResolve(this.app, 'live.state');
    if (!store) throw new Error('live.state is not resolvable.');
    if (!key) throw new Error('Usage: raw live:state {key}');

    const record = typeof store.snapshot === 'function' ? await store.snapshot(key) : await store.get?.(key);
    const history = flagOn(flags, 'history') && typeof store.history === 'function' ? await store.history(key) : undefined;
    const result = { key, record, history };

    if (flagOn(flags, 'json')) return result;
    console.log(JSON.stringify(result, null, 2));
    return result;
  }
}

export default LiveStateCommand;
