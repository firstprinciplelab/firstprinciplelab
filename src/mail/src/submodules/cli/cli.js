#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');

const generateKeyPair = promisify(crypto.generateKeyPair);
const { validateMailConfig, createSuppressionStore } = require('../enterprise');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [rawK, rawV] = a.slice(2).split('=');
      const k = rawK.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (rawV !== undefined) out[k] = rawV;
      else if (argv[i + 1] && !argv[i + 1].startsWith('-')) { out[k] = argv[i + 1]; i += 1; }
      else out[k] = true;
    } else out._.push(a);
  }
  return out;
}

function loadConfig(file) {
  const target = path.resolve(file || process.env.MAIL_CONFIG || path.join(process.cwd(), 'config', 'mail.js'));
  try { return { config: require(target), file: target }; }
  catch { return { config: {}, file: target, missing: true }; }
}

function print(value) {
  process.stdout.write(typeof value === 'string' ? value + '\n' : JSON.stringify(value, null, 2) + '\n');
}

async function cmdDoctor(args) {
  const { config, file, missing } = loadConfig(args.config);
  const result = validateMailConfig(config, { production: args.production === true ? true : undefined });
  print({ file, missing: !!missing, ...result });
  process.exitCode = result.ok ? 0 : 1;
}

async function cmdSuppressionAdd(args) {
  const email = args.email || args._[1];
  if (!email) throw new Error('Usage: mail:suppression:add user@example.com [--reason=bounced] [--dir=./var/mail-suppressions]');
  const store = createSuppressionStore({ type: 'fs', dir: args.dir || process.env.MAIL_SUPPRESSION_DIR || './var/mail-suppressions' });
  await store.init();
  const rec = await store.add(email, args.reason || 'manual', { source: 'cli' });
  await store.close?.();
  print(rec);
}

async function cmdSuppressionList(args) {
  const store = createSuppressionStore({ type: 'fs', dir: args.dir || process.env.MAIL_SUPPRESSION_DIR || './var/mail-suppressions' });
  await store.init();
  const rows = await store.list();
  await store.close?.();
  print(rows);
}

async function cmdDkimMake(args) {
  const domain = args.domain || process.env.MAIL_DKIM_DOMAIN || 'example.com';
  const selector = args.selector || process.env.MAIL_DKIM_SELECTOR || 'rn1';
  const outDir = path.resolve(args.dir || './dkim');
  const bits = Number(args.bits || 2048);

  await fs.mkdir(outDir, { recursive: true });
  const { publicKey, privateKey } = await generateKeyPair('rsa', { modulusLength: bits, publicExponent: 0x10001 });
  const privPem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const pubB64 = Buffer.from(pubDer).toString('base64');

  const privatePath = path.join(outDir, `${selector}.${domain}.private.pem`);
  const publicPath = path.join(outDir, `${selector}.${domain}.public.pem`);
  await fs.writeFile(privatePath, privPem, { mode: 0o600 });
  await fs.writeFile(publicPath, publicKey.export({ type: 'spki', format: 'pem' }));

  print({
    privatePath,
    publicPath,
    dns: `${selector}._domainkey.${domain} IN TXT "v=DKIM1; k=rsa; p=${pubB64}"`,
    env: {
      MAIL_DKIM_DOMAIN: domain,
      MAIL_DKIM_SELECTOR: selector,
      MAIL_DKIM_KEY_PATH: privatePath,
    },
  });
}

async function cmdQueueStats() {
  // This command is intentionally config-only unless an app bootstraps the queue.
  const { config } = loadConfig();
  print({ configured: config.queue || {}, note: 'Runtime queue stats are available from app.resolve("mail.ops").queueStats() or /mail/queue.' });
}

async function main() {
  const args = parseArgs(process.argv);
  const cmd = args._[0] || 'help';

  if (cmd === 'mail:doctor' || cmd === 'doctor') return cmdDoctor(args);
  if (cmd === 'mail:suppression:add' || cmd === 'suppression:add') return cmdSuppressionAdd(args);
  if (cmd === 'mail:suppression:list' || cmd === 'suppression:list') return cmdSuppressionList(args);
  if (cmd === 'mail:dkim:make' || cmd === 'dkim:make') return cmdDkimMake(args);
  if (cmd === 'mail:queue:stats' || cmd === 'queue:stats') return cmdQueueStats(args);

  process.stdout.write(`RawNode Mail CLI\n\nCommands:\n  mail:doctor [--config=./config/mail.js] [--production]\n  mail:dkim:make --domain=example.com --selector=rn1 [--dir=./dkim]\n  mail:suppression:add user@example.com [--reason=bounced] [--dir=./var/mail-suppressions]\n  mail:suppression:list [--dir=./var/mail-suppressions]\n  mail:queue:stats\n`);
}

main().catch((err) => {
  process.stderr.write((err && err.stack) ? err.stack + '\n' : String(err) + '\n');
  process.exit(1);
});
