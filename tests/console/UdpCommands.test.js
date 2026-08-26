'use strict';

// tests/console/UdpCommands.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from '../../src/console/Command.js';
import { CommandRegistry } from '../../src/console/CommandRegistry.js';
import { UdpDoctorCommand } from '../../src/console/commands/UdpDoctorCommand.js';
import { UdpStatsCommand } from '../../src/console/commands/UdpStatsCommand.js';
import { UdpSecretsGenerateCommand } from '../../src/console/commands/UdpSecretsGenerateCommand.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function outputCollector() {
  const lines = [];
  return {
    lines,
    write(value) { lines.push(String(value)); },
  };
}

function makeManager() {
  return {
    async inspect(options) {
      return { health: { ok: true }, options, kind: 'doctor' };
    },
    metrics() {
      return { kind: 'metrics', packets: 7 };
    },
    serverSnapshot(server) {
      return { kind: 'server', server };
    },
    prometheus() {
      return 'rawnode_udp_packets_total 7\n';
    },
  };
}

function makeApp(manager) {
  return {
    resolve(key) {
      if (key === 'udp.manager') return manager;
      if (key === 'events') return { dispatch() {} };
      throw new Error(`missing: ${key}`);
    },
  };
}

test('all UDP command classes use the canonical RawNode Command base', () => {
  const manager = makeManager();
  const app = makeApp(manager);
  assert.ok(new UdpDoctorCommand(app) instanceof Command);
  assert.ok(new UdpStatsCommand(app) instanceof Command);
  assert.ok(new UdpSecretsGenerateCommand(app) instanceof Command);
});

test('CommandRegistry auto-discovers all UDP commands from src/console/commands', async () => {
  const registry = new CommandRegistry(makeApp(makeManager()), { strict: true });
  await registry.discover(path.join(projectRoot, 'src/console/commands'), {
    recursive: true,
    once: false,
  });

  const names = registry.list().map((entry) => entry.name);
  assert.ok(names.includes('udp:doctor'));
  assert.ok(names.includes('udp:stats'));
  assert.ok(names.includes('udp:secrets:generate'));
  assert.equal(registry.resolveName('udp:key:generate'), 'udp:secrets:generate');
  assert.equal(registry.resolveName('udp:keys:generate'), 'udp:secrets:generate');
});

test('udp:doctor resolves the manager from the application and parses an optional server', async () => {
  const command = new UdpDoctorCommand(makeApp(makeManager()));
  assert.equal(command.parse(['udp:doctor', 'telemetry', '--json']), true);
  command._jsonMode = true;

  const result = await command.handle();
  assert.equal(result.kind, 'doctor');
  assert.equal(result.options.server, 'telemetry');
  assert.equal(result.options.requireListening, false);
});

test('udp:doctor preserves legacy manager-constructor and handle(args, output) behavior', async () => {
  const command = new UdpDoctorCommand(makeManager());
  const output = outputCollector();
  const code = await command.handle({ server: 'legacy' }, output);
  assert.equal(code, 0);
  assert.match(output.lines.join(''), /"server": "legacy"/);
});

test('udp:stats supports server snapshots and Prometheus output', async () => {
  const manager = makeManager();
  const command = new UdpStatsCommand(makeApp(manager));
  command.parse(['udp:stats', 'presence']);
  command._jsonMode = true;
  assert.deepEqual(await command.handle(), { kind: 'server', server: 'presence' });

  const prometheus = new UdpStatsCommand(makeApp(manager));
  prometheus.parse(['udp:stats', '--prometheus']);
  prometheus._jsonMode = true;
  assert.equal(await prometheus.handle(), 'rawnode_udp_packets_total 7\n');
});

test('udp:secrets:generate dry-run replaces placeholders without writing', async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'rawnode-udp-console-'));
  try {
    const envPath = path.join(temporary, '.env');
    const original = 'APP_KEY=change_me\nUDP_HANDSHAKE_SECRET=${APP_KEY}\nKEEP_ME=yes\n';
    await writeFile(envPath, original, 'utf8');

    const command = new UdpSecretsGenerateCommand(makeApp(makeManager()));
    assert.equal(command.parse(['udp:key:generate', `--file=${envPath}`, '--dry-run']), true);
    command._jsonMode = true;
    const result = await command.handle();

    assert.equal(result.dryRun, true);
    assert.equal(result.written, false);
    assert.deepEqual(new Set(result.generated), new Set(['APP_KEY', 'UDP_HANDSHAKE_SECRET']));
    assert.equal(await readFile(envPath, 'utf8'), original);
    assert.equal('secrets' in result, false);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('udp:secrets:generate writes independent keys atomically with restrictive permissions', async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'rawnode-udp-console-write-'));
  try {
    const envPath = path.join(temporary, '.env');
    await writeFile(envPath, 'APP_KEY=change_me\nUDP_HANDSHAKE_SECRET=${APP_KEY}\n', 'utf8');

    const command = new UdpSecretsGenerateCommand(makeApp(makeManager()));
    command.parse(['udp:secrets:generate', `--file=${envPath}`]);
    command._jsonMode = true;
    const result = await command.handle();
    const next = await readFile(envPath, 'utf8');

    assert.equal(result.written, true);
    assert.match(next, /^APP_KEY=[A-Za-z0-9_-]{64}$/m);
    assert.match(next, /^UDP_HANDSHAKE_SECRET=[A-Za-z0-9_-]{43}$/m);
    const appKey = /^APP_KEY=(.+)$/m.exec(next)[1];
    const udpKey = /^UDP_HANDSHAKE_SECRET=(.+)$/m.exec(next)[1];
    assert.notEqual(appKey, udpKey);

    if (process.platform !== 'win32') {
      const info = await stat(envPath);
      assert.equal(info.mode & 0o077, 0);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('UdpServiceProvider imports console-owned commands and contains no inline UDP command classes', async () => {
  const source = await readFile(
    path.join(projectRoot, 'src/foundation/providers/UdpServiceProvider.js'),
    'utf8',
  );

  assert.match(source, /#console\/commands\/UdpDoctorCommand\.js/);
  assert.match(source, /#console\/commands\/UdpStatsCommand\.js/);
  assert.match(source, /#console\/commands\/UdpSecretsGenerateCommand\.js/);
  assert.doesNotMatch(source, /export class UdpDoctorCommand\b/);
  assert.doesNotMatch(source, /export class UdpStatsCommand\b/);
  assert.doesNotMatch(source, /foundation\/providers\/commands\/UdpSecretsGenerateCommand/);
  assert.match(source, /new UdpDoctorCommand\(this\.app\)/);
  assert.match(source, /new UdpStatsCommand\(this\.app\)/);
  assert.match(source, /new UdpSecretsGenerateCommand\(this\.app\)/);
});