'use strict';

// src/console/commands/ViewClearCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, ensureBooted } from './LiveCommandSupport.js';

export class ViewClearCommand extends Command {
  signature = 'view:clear';
  description = 'Clear RawNode view/compiler/markdown caches when available.';

  async handle() {
    const flags = parseFlags();
    await ensureBooted(this.app);
    const manager = safeResolve(this.app, 'view.cache') || safeResolve(this.app, 'view.cacheManager');
    const view = safeResolve(this.app, 'view');
    let result;

    if (manager?.clear) result = await manager.clear();
    else if (view?.cache?.clear) result = await view.cache.clear();
    else if (view?.clearCache) result = await view.clearCache();
    else result = { ok: false, reason: 'view cache manager not available' };

    if (flagOn(flags, 'json')) return result;
    this.success('View cache clear attempted.');
    return result;
  }
}

export default ViewClearCommand;
