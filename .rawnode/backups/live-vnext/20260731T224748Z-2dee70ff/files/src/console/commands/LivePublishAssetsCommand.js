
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

async function collectFiles(directory, base = directory, output = []) {
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); }
  catch (error) {
    if (error?.code === 'ENOENT') return output;
    throw error;
  }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error(`Refusing to publish symlinked Live asset: ${path.join(directory, entry.name)}`);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectFiles(absolute, base, output);
    else if (entry.isFile()) output.push({ absolute, relative: path.relative(base, absolute) });
  }
  return output;
}

async function publishDirectory(sourceDirectory, destinationDirectory, assets, namePrefix = path.basename(sourceDirectory)) {
  for (const file of await collectFiles(sourceDirectory)) {
    const destination = path.join(destinationDirectory, file.relative);
    await copyFileAtomic(file.absolute, destination);
    assets.push({
      name: path.posix.join(namePrefix, file.relative.split(path.sep).join('/')),
      path: destination,
      sha256: await sha256File(destination),
    });
  }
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

    // live.js is an ESM entrypoint. Publish its relative module graph beside it
    // so ./live/protocol, ./live/delivery, and ./live/transport imports resolve
    // under both direct-resource and public-asset deployments.
    const moduleSource = path.join(path.dirname(source), 'live');
    if (!(await exists(moduleSource))) {
      throw new Error(`Live client module graph is missing: ${moduleSource}`);
    }
    await publishDirectory(moduleSource, path.join(destDir, 'live'), assets, 'live');

    // LiveClientTransport imports RawSocketClient through a relative ESM path.
    // Publish that complete client graph beside Live so the public asset tree is
    // self-contained and does not depend on an application-only import map.
    const rawSocketClientSource = await firstExisting([
      path.join(path.dirname(source), 'rawnode-ws', 'client'),
      path.join(root, 'resources/assets/js/rawnode-ws/client'),
      path.join(root, 'src/rawnode-live/resources/assets/js/rawnode-ws/client'),
      path.join(root, 'src/live/resources/assets/js/rawnode-ws/client'),
    ]);
    if (!rawSocketClientSource) {
      throw new Error('Could not find the canonical RawSocketClient browser module graph required by LiveClientTransport.');
    }
    await publishDirectory(
      rawSocketClientSource,
      path.join(destDir, 'rawnode-ws', 'client'),
      assets,
      'rawnode-ws/client',
    );

    if (devtoolsSource && !flagOn(flags, 'no-devtools')) {
      const devtoolsDest = path.join(destDir, 'live-devtools.js');
      await copyFileAtomic(devtoolsSource, devtoolsDest);
      assets.push({ name: 'live-devtools.js', path: devtoolsDest, sha256: await sha256File(devtoolsDest) });
    }

    const protocol = live?.manifest?.()?.protocol || null;
    const manifest = {
      module: 'rawnode-live',
      client: '3.1.3',
      protocolVersion: protocol?.version ?? protocol?.protocolVersion ?? 3,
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
