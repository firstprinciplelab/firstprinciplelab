'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildUdpClientManifest, renderUdpClientManifestModule } from '../udp/UdpClientManifest.js';

export default class UdpClientRoutesCommand {
  static command = 'udp:client-routes';
  static signature = 'udp:client-routes {--write=} {--json}';
  static description = 'Generate the service/device-safe RawNode UDP client route manifest.';
  static dependencies = ['app'];

  constructor(app) { this.app = app; }

  async handle(input = {}) {
    const routeManager = safeResolve(this.app, 'routes.manager') || safeResolve(this.app, 'routes');
    const manifest = buildUdpClientManifest({
      routeManager,
      protocolVersion: option(input, 'protocolVersion') || process.env.UDP_CLIENT_PROTOCOL_VERSION || '1.0.0',
    });
    const output = option(input, 'write') || option(input, 'output');
    if (output) {
      const absolute = path.resolve(String(output));
      await mkdir(path.dirname(absolute), { recursive: true });
      await writeFile(absolute, renderUdpClientManifestModule(manifest), 'utf8');
    }
    return manifest;
  }
}

function safeResolve(app, key) { try { return app?.resolve?.(key) || null; } catch { return null; } }
function option(input, key) { return input?.options?.[key] ?? input?.[key] ?? null; }
