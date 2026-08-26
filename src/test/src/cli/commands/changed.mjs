'use strict';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);

export async function gitChangedFiles(config, base = null) {
  const args = base ? ['diff', '--name-only', `${base}...HEAD`] : ['diff', '--name-only', 'HEAD'];
  const { stdout } = await exec('git', args, { cwd: config.rootDir, maxBuffer: 8 * 1024 * 1024 });
  return stdout.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
}
