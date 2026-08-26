#!/usr/bin/env node
'use strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const files = new Set([pkg.main, pkg.module, pkg.types, ...Object.values(pkg.exports || {}).flatMap((entry) => typeof entry === 'string' ? [entry] : Object.values(entry || {}).filter((value) => typeof value === 'string'))]);
for (const file of files) await access(path.resolve(root, file));
process.stdout.write(`Verified ${files.size} exported paths: OK\n`);
