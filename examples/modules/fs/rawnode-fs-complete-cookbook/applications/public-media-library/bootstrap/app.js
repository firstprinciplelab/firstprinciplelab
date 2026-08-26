import { bootFilesystemApplication } from '../../../examples/fs/_shared/framework-app.mjs';
import { mediaFilesystemConfig } from '../config/filesystem.js';
import MediaServiceProvider from '../app/Providers/MediaServiceProvider.js';
export async function createMediaApplication(options = {}) {
  const boot = await bootFilesystemApplication(mediaFilesystemConfig(options.root, options.environment || 'test'), { rootPath: options.root, startBackground: false });
  const mediaProvider = new MediaServiceProvider(boot.app); mediaProvider.register(); await mediaProvider.boot();
  return { ...boot, media: boot.app.resolve('media.storage'), async close() { await mediaProvider.teardown(); await boot.close(); } };
}
