import { createMediaApplication } from '../../../applications/public-media-library/bootstrap/app.js';
import { withTemporaryDirectory } from '../_shared/temp.mjs';
import { runMain } from '../_shared/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const application = await createMediaApplication({ root });
    try {
      return {
        ok: true,
        application: 'public-media-library',
        defaultDisk: application.app.storage().defaultDisk(),
        health: (await application.app.fs().health()).state,
      };
    } finally {
      await application.close();
    }
  }, 'rnfs-public-media-library-');
}

await runMain(import.meta.url, run);
