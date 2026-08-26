'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  generateJwtKey,
  generateJwtSecret,
  persistEnvironmentSecret,
} from '../src/jwt/console/helpers.js';
import {
  JWT_COMMANDS,
  JwtSecretGenerateCommand,
} from '../src/jwt/console/commands.js';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function decodePrefixed(value) {
  const separator = value.indexOf(':');
  assert.notEqual(separator, -1);
  const encoding = value.slice(0, separator);
  const encoded = value.slice(separator + 1);
  return Buffer.from(encoded, encoding);
}

test('generateJwtSecret creates an exact 32-byte base64 environment value', async () => {
  const generated = await generateJwtSecret({ bytes: 32, encoding: 'base64' });
  assert.equal(generated.bytes, 32);
  assert.equal(generated.encoding, 'base64');
  assert.match(generated.value, /^base64:/);
  assert.equal(decodePrefixed(generated.value).length, 32);
});

test('generateJwtSecret supports 64 bytes, base64url, and hex', async () => {
  const base64url = await generateJwtSecret({ bytes: 64, encoding: 'base64url' });
  assert.match(base64url.value, /^base64url:/);
  assert.equal(decodePrefixed(base64url.value).length, 64);

  const hex = await generateJwtSecret({ bytes: 64, encoding: 'hex' });
  assert.match(hex.value, /^hex:/);
  assert.equal(decodePrefixed(hex.value).length, 64);
});

test('existing HMAC key generation remains compatible and honors encoding', async () => {
  const generated = await generateJwtKey('HS256', { bytes: 32, encoding: 'base64' });
  assert.equal(generated.type, 'secret');
  assert.equal(generated.encoding, 'base64');
  assert.equal(Buffer.from(generated.secret, 'base64').length, 32);
  assert.equal(generated.secret.startsWith('base64:'), false);
});

test('persistEnvironmentSecret replaces placeholders atomically and protects real secrets', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-jwt-secret-'));
  const envFile = path.join(directory, '.env');

  try {
    await writeFile(envFile, 'APP_NAME=RawNode\nJWT_SECRET=base64:REPLACE_WITH_32_BYTE_RANDOM_BASE64_VALUE\n', 'utf8');
    const generated = await generateJwtSecret({ bytes: 32, encoding: 'base64' });
    const persisted = await persistEnvironmentSecret(generated, envFile, { name: 'JWT_SECRET' });

    assert.equal(persisted.replaced, true);
    assert.equal(persisted.created, false);
    const source = await readFile(envFile, 'utf8');
    assert.match(source, /^APP_NAME=RawNode$/m);
    assert.match(source, /^JWT_SECRET=base64:/m);
    assert.equal(source.includes('REPLACE_WITH_32_BYTE_RANDOM_BASE64_VALUE'), false);

    await assert.rejects(
      persistEnvironmentSecret(await generateJwtSecret({ bytes: 32 }), envFile, { name: 'JWT_SECRET' }),
      (error) => error?.code === 'jwt_secret_env_exists',
    );

    if (process.platform !== 'win32') {
      const metadata = await stat(envFile);
      assert.equal(metadata.mode & 0o077, 0);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('JwtSecretGenerateCommand redacts by default and supports value-only reveal', async () => {
  const command = new JwtSecretGenerateCommand();
  let output = '';
  const redacted = await command.handle(32, {
    silent: true,
    encoding: 'base64',
  });
  assert.equal(redacted.value, '[REDACTED]');
  assert.equal(redacted.bytes, 32);

  const revealed = await command.handle(32, {
    encoding: 'base64',
    reveal: true,
    valueOnly: true,
    stdout: { write(chunk) { output += chunk; } },
  });
  assert.match(output, /^base64:/);
  assert.equal(output.trim(), revealed);
  assert.equal(decodePrefixed(revealed).length, 32);
});

test('JWT command registry includes jwt:secret:generate', () => {
  const signatures = JWT_COMMANDS.map((Command) => new Command().signature);
  assert.ok(signatures.includes('jwt:secret:generate {bytes?}'));
});

test('RawNode Console parse-to-handle lifecycle generates the requested secret', async () => {
  const command = new JwtSecretGenerateCommand();
  let output = '';
  const parsed = command.parse([
    'jwt:secret:generate',
    '64',
    '--encoding',
    'base64',
    '--reveal',
    '--value-only',
  ]);

  assert.equal(parsed, true);
  command.flags.stdout = { write(chunk) { output += chunk; } };
  const value = await command.handle();
  assert.equal(value, output.trim());
  assert.match(value, /^base64:/);
  assert.equal(decodePrefixed(value).length, 64);
});

test('RawNode Console JSON mode returns one redacted result without self-printing', async () => {
  const command = new JwtSecretGenerateCommand();
  assert.equal(command.parse(['jwt:secret:generate', '32', '--encoding=base64', '--json']), true);
  const result = await command.handle();
  assert.equal(result.bytes, 32);
  assert.equal(result.value, '[REDACTED]');
});

test('RawNode Console command persists to an env file without revealing the value', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-jwt-command-env-'));
  const envFile = path.join(directory, '.env');
  try {
    await writeFile(envFile, 'JWT_SECRET=change_me_to_a_long_random_jwt_secret\n', 'utf8');
    const command = new JwtSecretGenerateCommand();
    assert.equal(command.parse([
      'jwt:secret:generate',
      '32',
      '--encoding',
      'base64',
      '--env-file',
      envFile,
      '--name',
      'JWT_SECRET',
      '--quiet',
    ]), true);

    const result = await command.handle();
    assert.equal(result.value, '[REDACTED]');
    assert.equal(result.persisted.replaced, true);
    const line = (await readFile(envFile, 'utf8')).trim();
    assert.match(line, /^JWT_SECRET=base64:/);
    assert.equal(decodePrefixed(line.slice('JWT_SECRET='.length)).length, 32);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('standalone CLI prints an exact env-safe value', async () => {
  const result = await exec(process.execPath, [
    path.join(root, 'bin', 'rawnode-jwt.js'),
    'secret:generate',
    '32',
    '--encoding',
    'base64',
    '--reveal',
    '--value-only',
  ], { cwd: root });

  const value = result.stdout.trim();
  assert.match(value, /^base64:/);
  assert.equal(decodePrefixed(value).length, 32);
});
