'use strict';

import path from 'node:path';
import inspector from 'node:inspector';
import { access, mkdir, rm, stat } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';

async function check(name, probe, recommendations = []) {
  try {
    const details = await probe();
    return { name, ok: true, details: details ?? null, recommendations: [] };
  } catch (error) {
    return { name, ok: false, error: { name: error.name, message: error.message, code: error.code }, recommendations };
  }
}

export async function diagnose(configuration) {
  const checks = [];
  checks.push(await check('node-version', () => ({ version: process.version, supported: Number(process.versions.node.split('.')[0]) >= 20 }), ['Use Node.js 20 or newer.']));
  checks.push(await check('root-directory', async () => { await access(configuration.rootDir); return { path: configuration.rootDir }; }, ['Correct rootDir or create the directory.']));
  checks.push(await check('output-directory', async () => { await mkdir(configuration.outputDir, { recursive: true }); const info = await stat(configuration.outputDir); return { path: configuration.outputDir, directory: info.isDirectory() }; }, ['Choose a writable outputDir.']));
  checks.push(await check('cache-directory', async () => { await mkdir(configuration.cache.directory, { recursive: true }); return { path: configuration.cache.directory }; }, ['Choose a writable cache.directory.']));
  checks.push(await check('inspector-coverage', async () => { const session = new inspector.Session(); session.connect(); session.disconnect(); return { available: true }; }, ['Run Node.js with inspector support.']));
  checks.push(await check('worker-threads', async () => {
    const worker = new Worker('const { parentPort } = require("node:worker_threads"); parentPort.postMessage("ok")', { eval: true });
    const value = await new Promise((resolve, reject) => { worker.once('message', resolve); worker.once('error', reject); });
    await worker.terminate();
    return { available: value === 'ok' };
  }, ['Enable worker_threads in the runtime.']));
  checks.push(await check('temporary-files', async () => { const directory = path.join(configuration.cache.directory, `.doctor-${process.pid}`); await mkdir(directory, { recursive: true }); await rm(directory, { recursive: true, force: true }); return { ok: true }; }, ['Ensure cache.directory supports create and delete operations.']));
  const ok = checks.every((entry) => entry.ok && entry.details?.supported !== false);
  return { schemaVersion: 1, ok, timestamp: new Date().toISOString(), configuration: { rootDir: configuration.rootDir, outputDir: configuration.outputDir, cacheDirectory: configuration.cache.directory, isolation: configuration.isolation }, checks };
}
