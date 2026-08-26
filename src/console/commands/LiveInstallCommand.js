'use strict';

// src/console/commands/LiveInstallCommand.js

import fs from 'node:fs/promises';
import path from 'node:path';
import { Command } from '../Command.js';
import { parseFlags, flagOn, appRoot, exists, ensureDir } from './LiveCommandSupport.js';
import { LivePublishAssetsCommand } from './LivePublishAssetsCommand.js';

const CONFIG_LIVE = `'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  enabled: process.env.LIVE_ENABLED !== 'false',
  secret: process.env.LIVE_SECRET || process.env.RAWNODE_LIVE_SECRET || process.env.APP_KEY,
  trace: bool('LIVE_TRACE', false),
  defaultRoom: process.env.LIVE_DEFAULT_ROOM || 'general',
  spaTarget: process.env.LIVE_SPA_TARGET || '#app',
  bootSummary: bool('LIVE_BOOT_SUMMARY', true),
  internalRoutes: bool('LIVE_INTERNAL_ROUTES', false),
  healthRoute: bool('LIVE_HEALTH_ROUTE', false),
  metricsRoute: bool('LIVE_METRICS_ROUTE', false),

  limits: {
    maxPacketBytes: process.env.LIVE_MAX_PACKET_BYTES || '512kb',
    maxActionPayloadBytes: process.env.LIVE_MAX_ACTION_BYTES || '256kb',
    maxHtmlBytes: process.env.LIVE_MAX_HTML_BYTES || '2mb',
    maxParams: int('LIVE_MAX_PARAMS', 32),
    maxEvents: int('LIVE_MAX_EVENTS', 64),
    snapshotTtlMs: int('LIVE_SNAPSHOT_TTL_MS', 30 * 60 * 1000),
  },

  actions: {
    explicit: bool('LIVE_EXPLICIT_ACTIONS', process.env.NODE_ENV === 'production'),
  },

  navigation: {
    sameOrigin: true,
    allowedPrefixes: ['/', '/dashboard', '/docs'],
    deny: ['/admin/impersonate'],
  },

  rooms: {
    defaultAllow: true,
    rooms: {
      'public.**': { presence: false },
      'tenant.{tenantId}.**': { presence: true },
      'private.{userId}.**': { presence: true, encrypted: true },
    },
  },

  state: {
    driver: process.env.LIVE_STATE_DRIVER || (process.env.REDIS_HOST ? 'redis' : 'memory'),
    prefix: process.env.LIVE_STATE_PREFIX || 'rawnode:live:state:',
    lockTtlMs: int('LIVE_STATE_LOCK_TTL_MS', 15_000),
    lockWaitMs: int('LIVE_STATE_LOCK_WAIT_MS', 10_000),
    maxHistory: int('LIVE_STATE_HISTORY', 10),
  },

  metrics: {
    enabled: process.env.LIVE_METRICS !== 'false',
    prefix: process.env.LIVE_METRICS_PREFIX || 'rawnode_live',
    historyLimit: int('LIVE_METRICS_HISTORY', 512),
  },

  cluster: {
    enabled: bool('LIVE_CLUSTER_ENABLED', false),
    channel: process.env.LIVE_CLUSTER_CHANNEL || 'rawnode:live',
  },

  idempotency: {
    maxEntries: int('LIVE_IDEMPOTENCY_MAX', 10_000),
  },

  components: {
    autoRegister: undefined,
    paths: ['app/Http/Live', 'app/Live'],
    recursive: true,
    aliases: true,
    naming: 'kebab',
  },
};
`;

export class LiveInstallCommand extends Command {
  signature = 'live:install';
  description = 'Install RawNode Live config, folders, assets, and safe defaults.';

  async handle() {
    const flags = parseFlags();
    const root = appRoot(this.app);
    const force = flagOn(flags, 'force', 'f');
    const dry = flagOn(flags, 'dry-run', 'dry');

    const created = [];
    const skipped = [];

    const writeFile = async (filePath, content) => {
      const rel = path.relative(root, filePath).replace(/\\/g, '/');
      if (!force && await exists(filePath)) { skipped.push(rel); return; }
      if (!dry) {
        await ensureDir(path.dirname(filePath));
        await fs.writeFile(filePath, content, 'utf8');
      }
      created.push(rel);
    };

    await writeFile(path.join(root, 'config/live.js'), CONFIG_LIVE);

    for (const dir of ['app/Http/Live', 'app/Live', 'resources/views/live', 'public/assets/rawnode']) {
      const abs = path.join(root, dir);
      if (!dry) await ensureDir(abs);
      created.push(`${dir}/`);
    }

    if (!dry) {
      const publisher = new LivePublishAssetsCommand(this.app);
      publisher.setVerbosity({ quiet: true, verbose: false });
      try { await publisher.handle(); } catch (error) { skipped.push(`assets (${error?.message || error})`); }
    }

    const result = { ok: true, created, skipped, dryRun: dry };
    if (flagOn(flags, 'json')) return result;

    this.success('RawNode Live install completed.');
    if (created.length) this.line(`Created/ensured: ${created.join(', ')}`);
    if (skipped.length) this.line(`Skipped: ${skipped.join(', ')}`);
    this.line('Add LIVE_SECRET to production .env before deploying.');
    return result;
  }
}

export default LiveInstallCommand;
