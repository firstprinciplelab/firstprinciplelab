'use strict';

// src/console/commands/ViewWarmCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, ensureBooted } from './LiveCommandSupport.js';

export class ViewWarmCommand extends Command {
  signature = 'view:warm {views}';
  description = 'Warm one or more RawNode views, comma-separated.';

  async handle() {
    const flags = parseFlags();
    await ensureBooted(this.app);
    const raw = String(this.argument('views') || '').trim();
    if (!raw) throw new Error('Usage: raw view:warm {view.one,view.two}');
    const views = raw.split(',').map((x) => x.trim()).filter(Boolean);
    const manager = safeResolve(this.app, 'view.cache') || safeResolve(this.app, 'view.cacheManager');
    const view = safeResolve(this.app, 'view');

    let result;
    if (manager?.warm) result = await manager.warm(views, {});
    else if (view?.render) {
      const warmed = [];
      const failed = [];
      for (const v of views) {
        try { await view.render(v, {}); warmed.push(v); } catch (error) { failed.push({ view: v, error: error?.message || String(error) }); }
      }
      result = { warmed, failed };
    } else result = { warmed: [], failed: views.map((v) => ({ view: v, error: 'view renderer not available' })) };

    if (flagOn(flags, 'json')) return result;
    this.success(`View warm attempted: ${views.join(', ')}`);
    return result;
  }
}

export default ViewWarmCommand;
