'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SUBPATHS = Object.freeze({
  'rawnode-colors': ['default', 'createColors', 'ColorsRuntime'],
  'rawnode-colors/core': ['createColors', 'ColorsRuntime', 'ColorsConfiguration'],
  'rawnode-colors/terminal': ['TerminalSession', 'TerminalWriter', 'SignalManager'],
  'rawnode-colors/components': ['ProgressBar', 'Spinner', 'Table', 'Box', 'Dashboard'],
  'rawnode-colors/themes': ['ThemeRegistry', 'DEFAULT_DARK_THEME', 'createSemanticPalette'],
  'rawnode-colors/plugins': ['PluginManager', 'HookBus'],
  'rawnode-colors/testing': ['MemoryTTY', 'FakeClock', 'OutputRecorder'],
  'rawnode-colors/renderers': ['AnsiRenderer', 'PlainRenderer', 'HtmlRenderer', 'TokenRenderer'],
  'rawnode-colors/observability': ['ColorsMetrics', 'ColorsHealth', 'formatPrometheus'],
  'rawnode-colors/security': ['TerminalSecurityPolicy', 'TrustedAnsi', 'scanTerminalSequences'],
  'rawnode-colors/data-sources': ['DataSource', 'DataSourceRegistry', 'HttpDataSource'],
  'rawnode-colors/integrations': ['ColorsServiceProvider', 'ColorsDoctorCommand', 'ColorLogFormatter'],
  'rawnode-colors/config': ['default'],
});

test('every documented package export resolves through the package export map', async () => {
  for (const [specifier, expected] of Object.entries(SUBPATHS)) {
    const module = await import(specifier);
    for (const name of expected) {
      assert.ok(name in module, `${specifier} should export ${name}`);
    }
  }
});

test('package remains dependency-free and publishes first-party declarations', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.deepEqual(pkg.optionalDependencies || {}, {});
  assert.deepEqual(pkg.peerDependencies || {}, {});

  for (const entry of Object.values(pkg.exports)) {
    if (!entry || typeof entry !== 'object' || !entry.types) continue;
    const declaration = path.join(root, entry.types.replace(/^\.\//, ''));
    assert.equal((await stat(declaration)).isFile(), true, `Missing declaration: ${entry.types}`);
  }
});

test('CLI shebang is the first byte and the entry point is executable', async () => {
  const file = path.join(root, 'bin', 'index.js');
  const source = await readFile(file, 'utf8');
  const info = await stat(file);
  assert.equal(source.startsWith('#!/usr/bin/env node\n'), true);
  assert.notEqual(info.mode & 0o111, 0);
});
