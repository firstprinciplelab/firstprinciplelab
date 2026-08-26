'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  renderWsClientManifest,
} from '../ws/WsClientManifest.js';

export class WsClientRoutesCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:client-routes {--format=} {--output=} {--pretty} {--include-unnamed}';
    this.description = 'Generate a browser-safe RawNode WebSocket route manifest.';
  }

  async handle(options = {}) {
    const manager = resolve(this.app, 'routes.manager') || resolve(this.app, 'routes');
    const router = manager?.ws || resolve(this.app, 'routes.ws');

    if (!router || typeof router.clientManifest !== 'function') {
      throw Object.assign(
        new Error('RawNode WebSocket route manager is unavailable.'),
        {
          code: 'WS_CLIENT_ROUTE_MANAGER_MISSING',
        },
      );
    }

    const manifest = router.clientManifest({
      includeUnnamed: booleanOption(options, 'include-unnamed'),
    });
    const output = option(options, 'output');
    const format = String(
      option(options, 'format') || inferFormat(output) || 'esm',
    ).toLowerCase();

    if (!output) {
      if (format === 'json') return manifest;
      return renderWsClientManifest(manifest, {
        format,
        pretty: options.pretty !== false,
      });
    }

    const root = path.resolve(this.app?.rootPath || process.cwd());
    const destination = confinedPath(root, output);
    const source = renderWsClientManifest(manifest, {
      format,
      pretty: options.pretty !== false,
    });

    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, source, 'utf8');

    return {
      ok: true,
      output: path.relative(root, destination) || path.basename(destination),
      format,
      routes: manifest.routes.length,
      fingerprint: manifest.fingerprint,
    };
  }
}

function resolve(app, key) {
  try {
    return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null;
  } catch {
    return null;
  }
}

function option(options, name) {
  return options?.[name] ?? options?.[camel(name)] ?? null;
}

function booleanOption(options, name) {
  const value = option(options, name);
  return value === true || value === 'true' || value === '1';
}

function inferFormat(output) {
  if (!output) return null;
  return String(output).toLowerCase().endsWith('.json') ? 'json' : 'esm';
}

function confinedPath(root, value) {
  const destination = path.resolve(root, String(value));
  const relative = path.relative(root, destination);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw Object.assign(
      new Error('WebSocket client manifest output must remain inside the application root.'),
      {
        code: 'WS_CLIENT_MANIFEST_OUTPUT_OUTSIDE_ROOT',
      },
    );
  }

  return destination;
}

function camel(value) {
  return String(value).replace(/-([a-z])/gu, (_match, letter) => letter.toUpperCase());
}

export default WsClientRoutesCommand;


