'use strict';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

function inside(root, candidate) { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function safeFile(value) { return String(value).replace(/[^A-Za-z0-9._-]/g, '-'); }
async function atomicWrite(file, data) { await mkdir(path.dirname(file), { recursive: true }); const temporary = `${file}.${process.pid}.${Date.now()}.tmp`; await writeFile(temporary, data); await rename(temporary, file); }

export class CssProductionBuilder {
  constructor(options = {}) { this.manager = options.manager; this.optimizer = options.optimizer; this.root = path.resolve(options.root || this.manager?.root || process.cwd()); this.outDir = options.outDir || 'public/build/rawnode-css'; this.manifestName = options.manifestName || 'css-build.json'; }
  plan(options = {}) { return this.optimizer.build(options); }
  async write(options = {}) {
    const plan = this.plan(options); const directory = path.resolve(this.root, options.outDir || this.outDir); if (!inside(this.root, directory)) throw Object.assign(new Error('CSS build directory is outside application root.'), { code: 'CSS_BUILD_PATH_OUTSIDE_ROOT' });
    if (options.clean === true) await rm(directory, { recursive: true, force: true }); await mkdir(directory, { recursive: true }); const files = [];
    for (const bundle of plan.bundles) { const fileName = `${safeFile(bundle.id)}.${bundle.hash.slice(0, 16)}.css`; const file = path.join(directory, fileName); await atomicWrite(file, bundle.cssText); files.push(Object.freeze({ id: bundle.id, file: path.relative(this.root, file).split(path.sep).join('/'), hash: bundle.hash, bytes: bundle.bytes, critical: bundle.critical, media: bundle.media, sourceSheets: [...bundle.sourceSheets] })); }
    const manifest = Object.freeze({ schemaVersion: 1, generatedAt: new Date().toISOString(), originalBytes: plan.originalBytes, bytes: plan.bytes, savedBytes: plan.savedBytes, savedPercent: plan.savedPercent, files: Object.freeze(files) }); const manifestFile = path.join(directory, this.manifestName); await atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`); return Object.freeze({ ok: true, directory, manifestFile, manifest });
  }
}
export default CssProductionBuilder;
