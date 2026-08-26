'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { ConfigLoader } from 'rawnode-test/config';
import { createTerminalStyler } from 'rawnode-test/reporters';

test('optional RawNode Colors adapter is used when configured and internal fallback remains available', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rnt-colors-'));
  const moduleFile = path.join(root, 'colors.mjs');
  await writeFile(moduleFile, `
export function createColors() {
  const fn = (value) => String(value);
  for (const name of ['bold','dim','red','green','yellow','blue','magenta','cyan','gray','reset']) fn[name] = (value) => '<' + name + '>' + value + '</' + name + '>';
  fn.strip = (value) => String(value).replace(/<\\/?[^>]+>/g, '');
  fn.capabilities = () => ({ level: 3 });
  fn.dispose = async () => { globalThis.__disposed = true; };
  return fn;
}
`, 'utf8');
  const config = await new ConfigLoader({ cwd: root }).load({ config: { colors: { enabled: true, module: './colors.mjs' } } });
  const stream = { isTTY: true, write() {} };
  const styler = await createTerminalStyler(config, stream);
  assert.equal(styler.green('ok'), '<green>ok</green>');
  assert.equal(styler.enabled, true);
  await styler.dispose();

  const plain = await createTerminalStyler(await new ConfigLoader({ cwd: root }).load({ config: { colors: { enabled: false } } }), { isTTY: false, write() {} });
  assert.equal(plain.red('\x1b[31muntrusted\x1b[0m'), 'untrusted');
  await plain.dispose();
  await rm(root, { recursive: true, force: true });
});
