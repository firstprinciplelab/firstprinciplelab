'use strict';

// src/console/commands/LiveInspectCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue, parseJsonInput, safeResolve, resolveLive } from './LiveCommandSupport.js';

function staticValue(Component, key, fallback = null) {
  return Object.prototype.hasOwnProperty.call(Component, key) ? Component[key] : fallback;
}

function describeActions(Component) {
  const actions = staticValue(Component, 'actions', null);
  if (Array.isArray(actions)) return actions.map(String);
  if (actions && typeof actions === 'object') return Object.keys(actions);
  return [];
}

export class LiveInspectCommand extends Command {
  signature = 'live:inspect {component}';
  description = 'Inspect a Live component registration, static metadata, and optional rendered output.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const registry = safeResolve(this.app, 'live.registry') || live.registry;
    const name = String(this.argument('component') || '').trim();
    if (!name) throw new Error('Usage: raw live:inspect {component} [--render] [--props={...}]');

    const Component = registry?.resolve?.(name);
    if (!Component) throw new Error(`Live component [${name}] is not registered.`);

    const result = {
      name,
      className: Component.name || '(anonymous)',
      view: staticValue(Component, 'view', null),
      rootTag: staticValue(Component, 'rootTag', 'div'),
      wrap: staticValue(Component, 'wrap', true),
      explicitActions: staticValue(Component, 'explicitActions', false),
      actions: describeActions(Component),
      listeners: staticValue(Component, 'listeners', null),
      persistence: {
        shouldPersist: !!staticValue(Component, 'shouldPersist', false),
        persistKey: staticValue(Component, 'persistKey', null),
        persistScope: staticValue(Component, 'persistScope', null),
        persistFields: staticValue(Component, 'persistFields', null),
      },
      broadcast: {
        shouldBroadcast: !!staticValue(Component, 'shouldBroadcast', false),
        broadcastRoom: staticValue(Component, 'broadcastRoom', null),
        broadcastFields: staticValue(Component, 'broadcastFields', null),
      },
    };

    if (flagOn(flags, 'render')) {
      const props = parseJsonInput(flagValue(flags, 'props', '{}'), {});
      result.html = await live.renderComponent(name, props, { cid: flagValue(flags, 'cid', `inspect-${Date.now()}`) });
    }

    if (flagOn(flags, 'json')) return result;
    console.log(JSON.stringify(result, null, 2));
    return result;
  }
}

export default LiveInspectCommand;
