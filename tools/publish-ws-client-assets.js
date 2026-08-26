#!/usr/bin/env node
'use strict';

import {
  cp,
  mkdir,
  rm,
} from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const source = path.join(root, 'src', 'ws', 'client');
const destination = path.join(
  root,
  'resources',
  'assets',
  'js',
  'rawnode-ws',
  'client',
);

await rm(destination, {
  recursive: true,
  force: true,
});
await mkdir(path.dirname(destination), {
  recursive: true,
});
await cp(source, destination, {
  recursive: true,
  force: true,
});

process.stdout.write(
  `Published RawNode WebSocket browser client to ${path.relative(root, destination)}\n`,
);
