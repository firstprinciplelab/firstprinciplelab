'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { BootProfileResolver } from '../../../src/console/execution/BootProfileResolver.js';
import { currentConsoleBootIntent } from '../../../src/console/execution/ConsoleBootContext.js';
import { CommandDescriptor } from '../../../src/console/contracts/CommandDescriptor.js';

class RuntimeProbe {
  constructor(app) { this.app = app; this.events = []; }
  setApplication(app) { this.app = app; return this; }
  async prepare() { this.events.push(['prepare', currentConsoleBootIntent(this.app)]); }
  async boot() { this.events.push(['boot', currentConsoleBootIntent(this.app)]); return this.app; }
  async shutdown() { this.events.push(['shutdown', currentConsoleBootIntent(this.app)]); }
  snapshot() { return { events: this.events.length }; }
}

test('selected command intent remains active through prepare, boot and execution', async () => {
  const app = {};
  const runtime = new RuntimeProbe(app);
  const resolver = new BootProfileResolver({ application: app, runtime });
  const descriptor = new CommandDescriptor({ signature: 'live:doctor', boot: 'application' });

  const result = await resolver.run(descriptor, { command: 'live:doctor' }, async () => {
    const active = currentConsoleBootIntent(app);
    assert.equal(active.command, 'live:doctor');
    assert.equal(active.profile, 'application');
    assert.equal(active.allowTransportStart, false);
    return 42;
  });

  assert.equal(result, 42);
  assert.equal(runtime.events[0][1].command, 'live:doctor');
  assert.equal(runtime.events[1][1].allowTransportAutoStart, false);
  assert.equal(currentConsoleBootIntent(app), null);
});

test('serve receives explicit ownership but provider auto-start remains embargoed', () => {
  const app = {};
  const resolver = new BootProfileResolver({ application: app, runtime: new RuntimeProbe(app) });
  const descriptor = new CommandDescriptor({ signature: 'serve {port}' });
  const intent = resolver.intentFor(descriptor, { command: 'serve' });
  assert.equal(intent.profile, 'full');
  assert.equal(intent.allowTransportStart, true);
  assert.equal(intent.allowTransportAutoStart, false);
  assert.equal(intent.allowBackgroundStart, true);
});
