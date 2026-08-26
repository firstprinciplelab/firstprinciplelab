#!/usr/bin/env node
'use strict';

import process from 'node:process';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { stat as fileStat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createRNFS } from '../src/fs/index.js';

const DESTRUCTIVE = new Set(['remove', 'rm', 'delete', 'move', 'mv']);

function parse(argv) {
  const args = [];
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) { args.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) {
      options[value.slice(2, equal)] = value.slice(equal + 1);
      continue;
    }
    const name = value.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      options[name] = next;
      index++;
    } else options[name] = true;
  }
  return { args, options };
}

function bool(value, fallback = false) {
  if (value == null) return fallback;
  if (value === true) return true;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function number(value, fallback = undefined) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function uri(value, disk = 'local') {
  const text = String(value || '');
  return text.includes('://') ? text : `local://${disk}/${text.replace(/^\/+/, '')}`;
}
function json(value, compact = false) {
  process.stdout.write(`${JSON.stringify(value, null, compact ? 0 : 2)}\n`);
}
function errorJson(error, verbose = false) {
  return {
    ok: false,
    error: {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
      status: error?.status || null,
      retryable: error?.retryable === true,
      delivery: error?.delivery || null,
      committed: error?.committed === true,
      details: error?.details || null,
      ...(verbose ? { stack: error?.stack || null } : {}),
    },
  };
}
function usage() {
  process.stdout.write([
    'RawNode FS enterprise CLI',
    '',
    '  rnfs list [uri-or-path] [--limit=100] [--cursor=TOKEN]',
    '  rnfs stat <uri-or-path>',
    '  rnfs cat <uri-or-path>',
    '  rnfs put <local-file> <uri-or-path> [--content-type=TYPE]',
    '  rnfs copy <source> <destination>',
    '  rnfs move <source> <destination> --apply',
    '  rnfs remove <uri-or-path> --apply',
    '  rnfs verify <uri-or-path> [--sha256=HEX]',
    '  rnfs capabilities [mount]',
    '  rnfs doctor',
    '',
    'Options:',
    '  --root=PATH       Local mount root (default: current directory)',
    '  --disk=NAME       Mount name for paths without a URI',
    '  --config=FILE     Load an ESM RNFS configuration object',
    '  --timeout=MS      Operation deadline',
    '  --json            Machine-readable output where applicable',
    '  --compact         Compact JSON output',
    '  --apply           Execute destructive move/remove commands',
    '  --verbose         Include stack traces in errors',
    '',
  ].join('\n'));
}

async function loadConfiguration(options) {
  if (options.config) {
    const absolute = path.resolve(String(options.config));
    const module = await import(pathToFileURL(absolute).href);
    const configured = module.default ?? module.config ?? module;
    if (!configured || typeof configured !== 'object') throw new TypeError('RNFS configuration module must export an object.');
    return structuredClone(configured);
  }
  const disk = String(options.disk || 'local');
  return {
    compatibility: { profile: 'compat' },
    audit: { enabled: false },
    health: { heartbeatMs: 0 },
    execution: {
      defaultTimeoutMs: number(options.timeout, 30_000),
      maxConcurrent: 16,
      maxQueued: 128,
    },
    mounts: {
      [disk]: {
        driver: 'local',
        root: path.resolve(String(options.root || process.cwd())),
        followSymlinks: false,
      },
    },
  };
}

const { args, options } = parse(process.argv.slice(2));
const command = String(args.shift() || 'help').toLowerCase();
const disk = String(options.disk || 'local');
const controller = new AbortController();
const onSignal = (name) => controller.abort(Object.assign(new Error(`RNFS command interrupted by ${name}.`), { code: 'RNFS_CLI_INTERRUPTED' }));
const sigint = () => onSignal('SIGINT');
const sigterm = () => onSignal('SIGTERM');
process.once('SIGINT', sigint);
process.once('SIGTERM', sigterm);

let rnfs = null;
try {
  if (command === 'help' || command === '--help' || command === '-h') {
    usage();
  } else {
    const configuration = await loadConfiguration(options);
    rnfs = createRNFS(configuration);
    await rnfs.init();
    const operationOptions = {
      signal: controller.signal,
      timeoutMs: number(options.timeout),
    };

    if (command === 'list' || command === 'ls') {
      const result = await rnfs.list(uri(args[0] || '/', disk), {
        ...operationOptions,
        limit: number(options.limit),
        cursor: options.cursor,
        delimiter: options.delimiter,
      });
      json({ ok: true, ...result }, bool(options.compact));
    } else if (command === 'stat') {
      json({ ok: true, stat: await rnfs.stat(uri(args[0], disk), operationOptions) }, bool(options.compact));
    } else if (command === 'cat') {
      if (!args[0]) throw new Error('Usage: rnfs cat <uri-or-path>');
      const stream = await rnfs.read(uri(args[0], disk), operationOptions);
      await pipeline(stream, process.stdout, { signal: controller.signal, end: false });
    } else if (command === 'put') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs put <local-file> <uri-or-path>');
      const info = await fileStat(path.resolve(source));
      if (!info.isFile()) throw new Error(`Source is not a regular file: ${source}`);
      const result = await rnfs.write(uri(destination, disk), createReadStream(path.resolve(source)), {
        ...operationOptions,
        contentLength: info.size,
        contentType: options['content-type'] || 'application/octet-stream',
        overwrite: !bool(options['no-overwrite']),
      });
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'copy' || command === 'cp') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs copy <source> <destination>');
      const result = await rnfs.copy(uri(source, disk), uri(destination, disk), operationOptions);
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'move' || command === 'mv') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs move <source> <destination> --apply');
      if (!bool(options.apply)) {
        json({ ok: true, dryRun: true, command: 'move', source: uri(source, disk), destination: uri(destination, disk) }, bool(options.compact));
      } else {
        const result = await rnfs.move(uri(source, disk), uri(destination, disk), operationOptions);
        json({ ok: true, result }, bool(options.compact));
      }
    } else if (command === 'remove' || command === 'rm' || command === 'delete') {
      const target = args[0];
      if (!target) throw new Error('Usage: rnfs remove <uri-or-path> --apply');
      if (!bool(options.apply)) {
        json({ ok: true, dryRun: true, command: 'remove', target: uri(target, disk) }, bool(options.compact));
      } else {
        const result = await rnfs.remove(uri(target, disk), { ...operationOptions, recursive: bool(options.recursive) });
        json({ ok: true, result }, bool(options.compact));
      }
    } else if (command === 'verify') {
      const target = args[0];
      if (!target) throw new Error('Usage: rnfs verify <uri-or-path> [--sha256=HEX]');
      const result = await rnfs.verify(uri(target, disk), { ...operationOptions, expectedSha256: options.sha256 });
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'capabilities') {
      json({ ok: true, capabilities: rnfs.capabilities(args[0] || null) }, bool(options.compact));
    } else if (command === 'doctor') {
      const health = await rnfs.health({ probe: bool(options.probe) });
      json({
        ok: health.ok !== false && health.state !== 'failed',
        health,
        capabilities: rnfs.capabilities(),
        execution: rnfs.executionSnapshot(),
      }, bool(options.compact));
      if (health.ok === false || health.state === 'failed') process.exitCode = 1;
    } else {
      throw Object.assign(new Error(`Unknown RNFS command '${command}'.`), { code: 'RNFS_CLI_UNKNOWN_COMMAND' });
    }
  }
} catch (error) {
  if (command !== 'cat' || bool(options.json)) json(errorJson(error, bool(options.verbose)), bool(options.compact));
  else process.stderr.write(`[rnfs] ${error?.message || error}\n`);
  process.exitCode = Number(error?.exitCode) || (error?.code === 'RNFS_CLI_UNKNOWN_COMMAND' ? 2 : 1);
} finally {
  process.off('SIGINT', sigint);
  process.off('SIGTERM', sigterm);
  try { await rnfs?.close?.(); }
  catch (error) {
    process.stderr.write(`[rnfs] close failed: ${error?.message || error}\n`);
    process.exitCode ||= 1;
  }
}
