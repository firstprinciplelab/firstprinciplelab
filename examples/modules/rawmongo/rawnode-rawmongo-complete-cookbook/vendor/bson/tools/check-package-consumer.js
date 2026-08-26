#!/usr/bin/env node
'use strict';

const { mkdtemp, writeFile, rm, mkdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`));
    });
  });
}

async function main() {
  const temporary = await mkdtemp(path.join(tmpdir(), 'raw-bson-consumer-'));
  try {
    const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
    const metadata = JSON.parse(packed.stdout);
    const tarball = path.join(temporary, metadata[0].filename);
    const consumer = path.join(temporary, 'consumer');
    await mkdir(consumer, { recursive: true });
    await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], { cwd: consumer });

    await writeFile(path.join(consumer, 'consumer.cjs'), `
      const BSON = require('raw-bson');
      const rawmongo = require('raw-bson/rawmongo');
      const legacy = require('raw-bson/legacy');
      const stream = require('raw-bson/stream');
      const bytes = BSON.serialize({ installed: true });
      if (!BSON.deserialize(bytes).installed) throw new Error('CJS roundtrip failed');
      if (typeof rawmongo.crc32c !== 'function') throw new Error('RawMongo subpath failed');
      if (Object.keys(legacy).length !== 31) throw new Error('Legacy contract failed');
      if (legacy.serialize === BSON.serialize) throw new Error('Legacy implementation is not independent');
      if (typeof BSON.encode !== 'function' || typeof BSON.encodeLeased !== 'function') throw new Error('Encoding aliases missing');
      if (typeof BSON.BsonArrayView !== 'function') throw new Error('Array view export missing');
      if (typeof stream.createDecodeStream !== 'function' || typeof stream.createEncodeStream !== 'function') throw new Error('Stream convenience exports missing');
    `);
    await run(process.execPath, ['consumer.cjs'], { cwd: consumer });

    await writeFile(path.join(consumer, 'consumer.mjs'), `
      import BSON, { serialize, encode, encodeLeased, encodeInto, deserialize, createBSON, BsonArrayView } from 'raw-bson';
      import { RawMongoBsonCodec } from 'raw-bson/rawmongo';
      import { BsonFixtureFactory } from 'raw-bson/testing';
      import { createDecodeStream, createEncodeStream } from 'raw-bson/stream';
      const bytes = serialize({ installed: true });
      if (!deserialize(bytes).installed) throw new Error('ESM roundtrip failed');
      if (!deserialize(encode({ alias: true })).alias) throw new Error('ESM encode alias failed');
      const lease = encodeLeased({ leased: true });
      lease.release();
      const target = new Uint8Array(64);
      encodeInto({ direct: true }, target);
      if (typeof BsonArrayView !== 'function') throw new Error('ESM array view export missing');
      const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
      const codec = new RawMongoBsonCodec(runtime);
      const message = codec.encodeOpMsg({ ping: 1, $db: 'admin' });
      message.release();
      await codec.close();
      new BsonFixtureFactory(1).document();
      if (typeof createDecodeStream !== 'function' || typeof createEncodeStream !== 'function') throw new Error('ESM stream convenience exports missing');
      const decodeStream = createDecodeStream();
      const encodeStream = createEncodeStream();
      decodeStream.destroy();
      encodeStream.destroy();
      if (!BSON.EJSON) throw new Error('Default export missing');
    `);
    await run(process.execPath, ['consumer.mjs'], { cwd: consumer });
    process.stdout.write('Installed CommonJS and ESM package consumers: OK\n');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
