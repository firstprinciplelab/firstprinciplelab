import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createStorageLink, inspectStorageLink, relativeLinkSource, unlinkStorageLink } from '#cookbook/storage-link-utils.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const link = Object.freeze({
      name: 'storage', root,
      source: 'public/storage', target: 'public/assets/images', url: '/assets/images',
      sourceAbs: path.join(root, 'public/storage'), targetAbs: path.join(root, 'public/assets/images'),
      strategy: 'symlink', relative: true, copyOnUnsupported: true, createSource: true, required: true, metadata: {},
    });
    await mkdir(link.sourceAbs, { recursive: true });
    await writeFile(path.join(link.sourceAbs, 'product.txt'), 'image-placeholder');
    const relative = relativeLinkSource(link.sourceAbs, link.targetAbs);
    const created = await createStorageLink(link, { verify: true, copyOnUnsupported: true });
    const inspected = await inspectStorageLink(link);
    assert.ok(['linked', 'conflict'].includes(inspected.status));
    assert.equal(await readFile(path.join(link.targetAbs, 'product.txt'), 'utf8'), 'image-placeholder');
    const browserUrl = `${link.url}/product.txt`;
    const removed = await unlinkStorageLink(link, created.action.startsWith('copy') ? { force: true, dangerouslyDeleteTarget: true } : {});
    assert.equal(await readFile(path.join(link.sourceAbs, 'product.txt'), 'utf8'), 'image-placeholder');
    assert.equal(removed.after.targetExists, false);
    return { ok: true, action: created.action, relativeTarget: relative, browserUrl, copyFallbackIsLiveSync: false };
  }, 'rnfs-link-');
}

await runMain(import.meta.url, run);
