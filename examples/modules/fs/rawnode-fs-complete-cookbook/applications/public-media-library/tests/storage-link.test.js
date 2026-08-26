import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createStorageLink, inspectStorageLink, unlinkStorageLink } from '../../../examples/fs/_shared/storage-link-utils.mjs';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
test('creates, inspects, and safely removes the public media link', async () => withTemporaryDirectory(async (root) => {
  const link={name:'storage',root,source:'public/storage',target:'public/assets/images',url:'/assets/images',sourceAbs:path.join(root,'public/storage'),targetAbs:path.join(root,'public/assets/images'),strategy:'symlink',relative:true,copyOnUnsupported:true,createSource:true,required:true,metadata:{}};
  await mkdir(link.sourceAbs,{recursive:true}); await writeFile(path.join(link.sourceAbs,'probe.txt'),'probe');
  const created=await createStorageLink(link,{verify:true,copyOnUnsupported:true}); const status=await inspectStorageLink(link); assert.ok(['linked','conflict'].includes(status.status)); assert.equal(await readFile(path.join(link.targetAbs,'probe.txt'),'utf8'),'probe');
  await unlinkStorageLink(link,created.action.startsWith('copy')?{force:true,dangerouslyDeleteTarget:true}:{}); assert.equal(await readFile(path.join(link.sourceAbs,'probe.txt'),'utf8'),'probe');
}));
