import { createVaultApplication } from '../../../applications/enterprise-storage-vault/bootstrap/app.js';
import { withTemporaryDirectory } from '../_shared/temp.mjs';
import { runMain } from '../_shared/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const application = await createVaultApplication({ root });
    try {
      return {
        ok: true,
        application: 'enterprise-storage-vault',
        defaultDisk: application.app.storage().defaultDisk(),
        capabilityMounts: Object.keys(application.app.fs().capabilities()),
      };
    } finally {
      await application.close();
    }
  }, 'rnfs-enterprise-vault-');
}

await runMain(import.meta.url, run);
