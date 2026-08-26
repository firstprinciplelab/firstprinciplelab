#!/usr/bin/env node
'use strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const declarations = new Set([pkg.types]);
for (const entry of Object.values(pkg.exports || {})) if (entry && typeof entry === 'object' && entry.types) declarations.add(entry.types);
for (const file of declarations) await access(path.resolve(root, file));
process.stdout.write(`Verified ${declarations.size} declaration entry points: OK\n`);
