'use strict';

// src/console/commands/LivePublishAssetsCommand.js

import fs from 'node:fs/promises';
import path from 'node:path';
import { Command } from '../Command.js';
import {
  parseFlags,
  flagOn,
  flagValue,
  appRoot,
  exists,
  copyFileAtomic,
  sha256File,
  writeJsonAtomic,
  resolveLive,
} from './LiveCommandSupport.js';

async function firstExisting(paths) {
  for (const candidate of paths) {
    if (candidate && await exists(candidate)) return candidate;
  }
  return null;
}

export class LivePublishAssetsCommand extends Command {
  signature = 'live:publish-assets';
  description = 'Publish RawNode Live browser assets and asset manifest.';

  async handle() {
    const flags = parseFlags();
    const root = appRoot(this.app);
    const live = await resolveLive(this.app).catch(() => null);
    const clean = flagOn(flags, 'clean');

    const source = flagValue(flags, 'source')
      ? path.resolve(root, String(flagValue(flags, 'source')))
      : await firstExisting([
          path.join(root, 'resources/assets/js/live.js'),
          path.join(root, 'src/rawnode-live/resources/assets/js/live.js'),
          path.join(root, 'src/live/resources/assets/js/live.js'),
        ]);

    if (!source) throw new Error('Could not find Live client asset. Expected resources/assets/js/live.js.');

    const devtoolsSource = await firstExisting([
      path.join(root, 'resources/assets/js/live-devtools.js'),
      path.join(root, 'src/rawnode-live/resources/assets/js/live-devtools.js'),
    ]);

    const destDir = flagValue(flags, 'dest')
      ? path.resolve(root, String(flagValue(flags, 'dest')))
      : path.join(root, 'public/assets/rawnode');

    if (clean) await fs.rm(destDir, { recursive: true, force: true });
    await fs.mkdir(destDir, { recursive: true });

    const liveDest = path.join(destDir, 'live.js');
    await copyFileAtomic(source, liveDest);

    const assets = [{ name: 'live.js', path: liveDest, sha256: await sha256File(liveDest) }];

    if (devtoolsSource && !flagOn(flags, 'no-devtools')) {
      const devtoolsDest = path.join(destDir, 'live-devtools.js');
      await copyFileAtomic(devtoolsSource, devtoolsDest);
      assets.push({ name: 'live-devtools.js', path: devtoolsDest, sha256: await sha256File(devtoolsDest) });
    }

    const protocol = live?.manifest?.()?.protocol || null;
    const manifest = {
      module: 'rawnode-live',
      client: '3.0',
      protocolVersion: protocol?.version ?? protocol?.protocolVersion ?? 2,
      builtAt: new Date().toISOString(),
      source: path.relative(root, source).replace(/\\/g, '/'),
      publicPath: '/assets/rawnode/live.js',
      assets: assets.map((asset) => ({ ...asset, path: path.relative(root, asset.path).replace(/\\/g, '/') })),
    };

    const manifestPath = path.join(destDir, 'live.manifest.json');
    await writeJsonAtomic(manifestPath, manifest);

    try {
      if (this.app && typeof this.app.singleton === 'function') this.app.singleton('live.assetManifest', () => manifest);
    } catch {}

    const result = { ok: true, destDir: path.relative(root, destDir).replace(/\\/g, '/'), manifest };
    if (flagOn(flags, 'json')) return result;

    this.success(`Published Live assets to ${result.destDir}`);
    for (const asset of manifest.assets) this.line(` - ${asset.path} sha256=${asset.sha256.slice(0, 16)}…`);
    return result;
  }
}

export default LivePublishAssetsCommand;
