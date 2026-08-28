#!/usr/bin/env node
'use strict';

import { writeFile } from 'node:fs/promises';
import { commandCatalogueSnapshot } from '../commands/catalog/index.js';

const snapshot = commandCatalogueSnapshot();
await writeFile(new URL('../COMMAND_CATALOGUE.json', import.meta.url), `${JSON.stringify(snapshot, null, 2)}\n`);
process.stdout.write(`Command catalogue written: ${snapshot.count} commands\n`);
