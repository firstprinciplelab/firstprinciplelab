import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function temporaryDirectory(prefix = 'rnfs-cookbook-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function removeDirectory(directory) {
  if (!directory) return;
  await rm(directory, { recursive: true, force: true });
}

export async function withTemporaryDirectory(fn, prefix = 'rnfs-cookbook-') {
  const directory = await temporaryDirectory(prefix);
  try { return await fn(directory); }
  finally { await removeDirectory(directory); }
}
