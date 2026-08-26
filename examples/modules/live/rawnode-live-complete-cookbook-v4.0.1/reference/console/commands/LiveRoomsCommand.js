'use strict';

// src/console/commands/LiveRoomsCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, resolveLive } from './LiveCommandSupport.js';

export class LiveRoomsCommand extends Command {
  signature = 'live:rooms';
  description = 'Inspect configured RawNode Live room policies.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const policy = safeResolve(this.app, 'live.rooms') || safeResolve(this.app, 'live.roomPolicy') || live.roomPolicy;
    const snapshot = typeof policy?.snapshot === 'function' ? policy.snapshot() : { rooms: [] };

    if (flagOn(flags, 'json')) return snapshot;

    this.section('RawNode Live Rooms');
    const rooms = Array.isArray(snapshot.rooms) ? snapshot.rooms : [];
    if (!rooms.length) {
      this.warning('No explicit room policies configured.');
      return snapshot;
    }
    const rows = [['Pattern', 'Presence', 'Encrypted']];
    for (const room of rooms) rows.push([room.pattern || room.name || '', room.presence ? 'yes' : 'no', room.encrypted ? 'yes' : 'no']);
    this.table(rows);
    return snapshot;
  }
}

export default LiveRoomsCommand;
