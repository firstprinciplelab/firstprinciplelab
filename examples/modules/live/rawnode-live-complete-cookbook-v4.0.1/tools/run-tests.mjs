#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root = path.resolve(new URL('..', import.meta.url).pathname);
async function walk(directory, output = []) { for (const entry of await readdir(directory, { withFileTypes: true })) { const absolute=path.join(directory,entry.name); if(entry.isDirectory()) await walk(absolute,output); else if(entry.isFile()&&entry.name.endsWith('.test.js')) output.push(path.relative(root,absolute)); } return output; }
const files = [...await walk(path.join(root,'examples')), ...await walk(path.join(root,'applications'))].sort();
if (!files.length) throw new Error('No test files found.');
const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: { ...process.env, TERM: process.env.TERM || 'dumb' } });
child.once('close', (code) => { process.exitCode = code ?? 1; });
