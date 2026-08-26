'use strict';

// src/console/commands/LiveTestCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue, parseJsonInput, resolveLive } from './LiveCommandSupport.js';

async function loadLiveTestCase() {
  try {
    return (await import('#rawnode-live/src/testing/LiveTestCase.js')).LiveTestCase;
  } catch {
    try { return (await import('../../live/src/testing/LiveTestCase.js')).LiveTestCase; }
    catch (error) { throw new Error(`LiveTestCase not available. Install src/rawnode-live/src/testing files. ${error?.message || error}`); }
  }
}

export class LiveTestCommand extends Command {
  signature = 'live:test {component} {action}';
  description = 'Smoke-test a Live component render and optional action through the real runtime.';

  async handle() {
    const flags = parseFlags();
    await resolveLive(this.app);
    const component = String(this.argument('component') || '').trim();
    const action = String(this.argument('action') || '').trim();
    if (!component) throw new Error('Usage: raw live:test {component} [action] [--props={...}] [--params=[...]]');

    const LiveTestCase = await loadLiveTestCase();
    const props = parseJsonInput(flagValue(flags, 'props', '{}'), {});
    const params = parseJsonInput(flagValue(flags, 'params', '[]'), []);

    const test = await LiveTestCase.mount(this.app, component, props);
    const result = {
      ok: true,
      component,
      rendered: !!test.html,
      htmlBytes: Buffer.byteLength(test.html || ''),
      state: test.state(),
      events: test.connection.events(),
    };

    if (action) {
      await test.call(action, params);
      test.assertOk();
      result.action = action;
      result.state = test.state();
      result.events = test.connection.events();
      result.htmlBytes = Buffer.byteLength(test.html || '');
    }

    if (flagOn(flags, 'contains')) test.assertHtmlContains(String(flagValue(flags, 'contains')));

    if (flagOn(flags, 'json')) return result;
    this.success(`Live test passed for ${component}${action ? `::${action}` : ''}`);
    this.line(`HTML bytes: ${result.htmlBytes}`);
    this.line(`State: ${JSON.stringify(result.state)}`);
    return result;
  }
}

export default LiveTestCommand;
