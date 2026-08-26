'use strict';

// src/console/commands/LiveActionCommand.js

import { randomUUID } from 'node:crypto';
import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue, parseJsonInput, resolveLive, extractLiveAttrs } from './LiveCommandSupport.js';

class ConsoleLiveConnection {
  constructor() { this.sent = []; this.rooms = new Set(); this.transport = 'console'; }
  send(event, data) { this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(room); return true; }
  leave(room) { this.rooms.delete(room); return true; }
  id() { return 'console-live-action'; }
}

export class LiveActionCommand extends Command {
  signature = 'live:action {component} {action}';
  description = 'Run one Live action through the real runtime loop for diagnostics.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const component = String(this.argument('component') || '').trim();
    const action = String(this.argument('action') || '').trim();
    if (!component || !action) throw new Error('Usage: raw live:action {component} {action} [--props={...}] [--params=[...]]');

    const props = parseJsonInput(flagValue(flags, 'props', '{}'), {});
    const params = parseJsonInput(flagValue(flags, 'params', '[]'), []);
    const cid = String(flagValue(flags, 'cid', `cli-${Date.now()}`));
    const html = await live.renderComponent(component, props, { cid });
    const attrs = extractLiveAttrs(html);

    const conn = new ConsoleLiveConnection();
    await live.handleLiveAction(conn, {
      name: component,
      cid,
      action,
      actionId: String(flagValue(flags, 'action-id', randomUUID?.() || `${Date.now()}`)),
      params: Array.isArray(params) ? params : [params],
      renderId: String(flagValue(flags, 'render-id', `cli-render-${Date.now()}`)),
      data: attrs.data,
      checksum: attrs.checksum,
      snapshot: attrs.snapshot,
      signature: attrs.signature,
      room: flagValue(flags, 'room', undefined),
    });

    const response = conn.sent.find(([event]) => event === 'live_response')?.[1] || null;
    const result = { ok: !!response, sent: conn.sent, response };

    if (flagOn(flags, 'json')) return result;
    console.log(JSON.stringify(result, null, 2));
    return result;
  }
}

export default LiveActionCommand;
