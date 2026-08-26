'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import { TerminalProfile } from '../../src/capability/TerminalProfile.js';

class MutableTTY extends EventEmitter {
  constructor() {
    super();
    this.isTTY = true;
    this.columns = 80;
    this.rows = 24;
  }

  write() { return true; }
}

test('terminal profile refreshes detected capabilities and dimensions', () => {
  const stream = new MutableTTY();
  let level = 1;
  let links = false;
  const detector = {
    env: { TERM: 'xterm-256color', CI: 'true' },
    level: () => level,
    supportsHyperlinks: () => links,
    supportsUnicode: () => true,
  };

  const profile = new TerminalProfile({ stream, detector });
  assert.deepEqual(
    { level: profile.colorLevel, links: profile.hyperlinks, columns: profile.columns, rows: profile.rows },
    { level: 1, links: false, columns: 80, rows: 24 },
  );

  level = 3;
  links = true;
  stream.columns = 132;
  stream.rows = 48;
  profile.refresh();

  assert.deepEqual(
    { level: profile.colorLevel, links: profile.hyperlinks, columns: profile.columns, rows: profile.rows },
    { level: 3, links: true, columns: 132, rows: 48 },
  );
  assert.equal(profile.ci, true);
});

test('terminal profile preserves explicit overrides and historical constructor shape', () => {
  const stream = new MutableTTY();
  const detector = {
    level: () => 3,
    supportsHyperlinks: () => true,
    supportsUnicode: () => false,
  };

  const historical = new TerminalProfile(stream, detector);
  assert.equal(historical.colorLevel, 3);

  const explicit = new TerminalProfile({
    stream,
    detector,
    colorLevel: 0,
    hyperlinks: false,
    unicode: true,
    columns: 90,
    rows: 30,
    env: {},
  });

  stream.columns = 200;
  stream.rows = 100;
  explicit.refresh();
  assert.deepEqual(explicit.snapshot(), {
    isTTY: true,
    colorLevel: 0,
    hyperlinks: false,
    columns: 90,
    rows: 30,
    unicode: true,
    ci: false,
    term: '',
    termProgram: '',
    platform: process.platform,
  });
});
