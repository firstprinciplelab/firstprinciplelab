#!/usr/bin/env node
'use strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import manifest from '../app/Chat/Protocol/ChatProtocolContract.js';
const target = resolve(process.cwd(), process.argv[2] || 'resources/assets/js/chat/generated/ws-routes.js');
await mkdir(dirname(target), { recursive: true });
const source = `'use strict';\n\nexport default Object.freeze(${JSON.stringify(manifest, null, 2)});\n`;
await writeFile(target, source, 'utf8');
console.log(JSON.stringify({ ok: true, target, fingerprint: manifest.fingerprint, routes: manifest.routes.length }, null, 2));
