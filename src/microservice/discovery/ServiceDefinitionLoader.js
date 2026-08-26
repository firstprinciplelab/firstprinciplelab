'use strict';

import path from 'node:path';
import { access, realpath, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { MicroserviceConfigurationError } from '../errors/MicroserviceError.js';

export class ServiceDefinitionLoader {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.enforceRoot = options.enforceRoot !== false; this.maxFiles = Math.max(1, Number(options.maxFiles) || 1_000); this.cache = new Map(); this.sequence = 0; }
  async load(files = [], options = {}) {
    if (files.length > this.maxFiles) throw new MicroserviceConfigurationError(`Microservice definition files exceed ${this.maxFiles}.`, { code: 'MICROSERVICE_DEFINITION_FILE_LIMIT' });
    const loaded = []; const skipped = [];
    for (const file of files) {
      const absolute = path.isAbsolute(file) ? path.normalize(file) : path.resolve(this.root, file);
      if (this.enforceRoot && !inside(this.root, absolute)) throw new MicroserviceConfigurationError(`Microservice definition file is outside the application root: ${file}`, { code: 'MICROSERVICE_DEFINITION_OUTSIDE_ROOT' });
      try {
        await access(absolute); const info = await stat(absolute); if (!info.isFile()) throw new Error('not a file');
        if (this.enforceRoot && !inside(this.root, await realpath(absolute))) throw new Error('symlink outside root');
      } catch (error) {
        if (error?.code === 'ENOENT' && options.required !== true) { skipped.push({ file, reason: 'missing' }); continue; }
        throw new MicroserviceConfigurationError(`Unable to load microservice definition file '${file}'.`, { cause: error, code: 'MICROSERVICE_DEFINITION_UNAVAILABLE' });
      }
      const url = pathToFileURL(absolute); if (options.reload === true) url.searchParams.set('rawnode_microservice_reload', `${Date.now()}-${++this.sequence}`);
      const module = await import(url.href); const candidate = module.default || module.register || module.services || module;
      this.cache.set(absolute, { file: absolute, module, loadedAt: Date.now() }); loaded.push({ file: absolute, module, candidate });
    }
    return { loaded, skipped };
  }
  snapshot() { return { root: this.root, files: [...this.cache.values()].map(({ file, loadedAt }) => ({ file, loadedAt })) }; }
}
function inside(root, candidate) { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
export default ServiceDefinitionLoader;
