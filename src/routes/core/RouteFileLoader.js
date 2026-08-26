'use strict';

import { access, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import RouteSourceContext from './RouteSourceContext.js';
import { RouteConfigurationError } from './errors/RouteError.js';
import {
  invokeRouteModuleRegistrar,
  normalizeRouteModulePolicy,
} from './RouteModule.js';

const DEFAULT_EXTENSIONS = Object.freeze(['.js', '.mjs']);

/**
 * Deterministic, asynchronous route-file loader.
 *
 * All path validation happens before dynamic import. No filesystem or import
 * work is performed from a request, frame, event or datagram hot path.
 */
export class RouteFileLoader {
  constructor(options = {}) {
    this.rootPath = path.resolve(options.rootPath || process.cwd());
    this.production = options.production === true;
    const security = options.security || {};
    this.security = Object.freeze({
      enforceRoot: security.enforceRoot === true,
      allowAbsolutePaths: security.allowAbsolutePaths === true,
      allowedExtensions: Object.freeze(normalizeExtensions(security.allowedExtensions)),
      maxPathBytes: positiveInteger(security.maxPathBytes, 4_096),
      maxRouteFiles: positiveInteger(security.maxRouteFiles, 16),
    });

    const moduleLoading = options.moduleLoading || {};
    this.moduleLoading = Object.freeze({
      defaultExportPolicy: normalizeRouteModulePolicy(
        moduleLoading.defaultExportPolicy,
        'auto',
      ),
    });

    this.cache = new Map();
    this._loadPromise = null;
    this.sequence = 0;
  }

  async load(entries, options = {}) {
    if (this._loadPromise && options.reload !== true) return await this._loadPromise;
    const work = this._load(entries, options);
    if (options.reload !== true) this._loadPromise = work;
    try { return await work; }
    finally { if (options.reload !== true) this._loadPromise = null; }
  }

  async _load(entries, options) {
    const normalized = normalizeEntries(entries);
    if (normalized.length > this.security.maxRouteFiles) {
      throw new RouteConfigurationError(
        `Configured route files exceed the maximum of ${this.security.maxRouteFiles}.`,
        {
          code: 'ROUTE_FILE_LIMIT_EXCEEDED',
          details: { count: normalized.length, max: this.security.maxRouteFiles },
        },
      );
    }

    const loaded = [];
    const skipped = [];

    for (const entry of normalized) {
      const { absolute, source } = this.resolve(entry.file, entry.protocol);
      try {
        await access(absolute);
        const information = await stat(absolute);
        if (!information.isFile()) {
          throw new RouteConfigurationError(
            `Route path is not a regular file: ${absolute}`,
            {
              code: 'ROUTE_FILE_NOT_REGULAR',
              protocol: entry.protocol,
              details: { file: absolute, source },
            },
          );
        }
        if (this.security.enforceRoot) {
          const canonical = await realpath(absolute);
          if (!insideRoot(this.rootPath, canonical)) {
            throw new RouteConfigurationError(
              'Route file resolves outside the application root through a symbolic link.',
              {
                code: 'ROUTE_FILE_SYMLINK_OUTSIDE_ROOT',
                protocol: entry.protocol,
                details: { file: absolute, canonical, rootPath: this.rootPath },
              },
            );
          }
        }
      } catch (error) {
        if (error?.code === 'ENOENT' && entry.required !== true) {
          skipped.push({ protocol: entry.protocol, file: absolute, source, reason: 'missing' });
          continue;
        }
        if (error instanceof RouteConfigurationError) throw error;
        throw new RouteConfigurationError(
          `Required route file is unavailable: ${absolute}`,
          {
            cause: error,
            code: 'ROUTE_FILE_UNAVAILABLE',
            protocol: entry.protocol,
            details: { file: absolute, source },
          },
        );
      }

      const url = pathToFileURL(absolute);
      if (options.reload === true && !this.production) {
        url.searchParams.set('rawnode_routes_reload', `${Date.now()}-${++this.sequence}`);
      }

      let moduleNamespace;

      try {
        moduleNamespace = await RouteSourceContext.run(
          source,
          () => import(url.href),
        );
      } catch (cause) {
        const causeChain = describeErrorChain(
          cause,
          {
            includeStack: !this.production,
            maxDepth: 12,
          },
        );

        throw new RouteConfigurationError(
          `Failed to import ${entry.protocol} routes from ${source}: ` +
            errorHeadline(cause),
          {
            cause,
            code: 'ROUTE_FILE_IMPORT_FAILED',
            protocol: entry.protocol,
            details: {
              file: absolute,
              source,
              phase: 'import',
              cause: causeChain[0] || null,
              causeChain,
            },
          },
        );
      }

      let registration;

      try {
        registration = await invokeRouteModuleRegistrar(
          moduleNamespace,
          {
            context: options.context || null,
            protocol: entry.protocol,
            file: absolute,
            source,
            reload: options.reload === true,
            defaultExportPolicy:
              options.invokeDefault === false
                ? 'ignore'
                : (
                  options.defaultExportPolicy ||
                  this.moduleLoading.defaultExportPolicy
                ),
          },
        );
      } catch (cause) {
        const causeChain = describeErrorChain(
          cause,
          {
            includeStack: !this.production,
            maxDepth: 12,
          },
        );

        throw new RouteConfigurationError(
          `Failed to register ${entry.protocol} routes from ${source}: ` +
            errorHeadline(cause),
          {
            cause,
            code: 'ROUTE_FILE_REGISTRAR_FAILED',
            protocol: entry.protocol,
            details: {
              file: absolute,
              source,
              phase: 'registration',
              cause: causeChain[0] || null,
              causeChain,
            },
          },
        );
      }

      const key = `${entry.protocol}:${absolute}`;
      this.cache.set(key, {
        protocol: entry.protocol,
        file: absolute,
        source,
        module: moduleNamespace,
        registration,
        loadedAt: Date.now(),
      });
      loaded.push({
        protocol: entry.protocol,
        file: absolute,
        source,
        registration,
      });
    }

    return { loaded, skipped };
  }

  resolve(file, protocol = null) {
    const requested = String(file || '');
    if (!requested || requested.includes('\0')) {
      throw new RouteConfigurationError('Route-file path is empty or invalid.', {
        code: 'ROUTE_FILE_PATH_INVALID',
        protocol,
      });
    }
    if (Buffer.byteLength(requested) > this.security.maxPathBytes) {
      throw new RouteConfigurationError(
        `Route-file path exceeds ${this.security.maxPathBytes} bytes.`,
        {
          code: 'ROUTE_FILE_PATH_TOO_LONG',
          protocol,
          details: { maxPathBytes: this.security.maxPathBytes },
        },
      );
    }

    const suppliedAbsolute = path.isAbsolute(requested);
    if (suppliedAbsolute && !this.security.allowAbsolutePaths) {
      throw new RouteConfigurationError('Absolute route-file paths are disabled.', {
        code: 'ROUTE_ABSOLUTE_PATH_FORBIDDEN',
        protocol,
        details: { file: requested },
      });
    }

    const absolute = suppliedAbsolute
      ? path.normalize(requested)
      : path.resolve(this.rootPath, requested);

    if (this.security.enforceRoot && !insideRoot(this.rootPath, absolute)) {
      throw new RouteConfigurationError('Route file resolves outside the application root.', {
        code: 'ROUTE_FILE_OUTSIDE_ROOT',
        protocol,
        details: { file: absolute, rootPath: this.rootPath },
      });
    }

    const extension = path.extname(absolute).toLowerCase();
    if (!this.security.allowedExtensions.includes(extension)) {
      throw new RouteConfigurationError(
        `Route-file extension '${extension || '(none)'}' is not allowed.`,
        {
          code: 'ROUTE_FILE_EXTENSION_FORBIDDEN',
          protocol,
          details: {
            file: absolute,
            extension,
            allowed: this.security.allowedExtensions,
          },
        },
      );
    }

    const source = insideRoot(this.rootPath, absolute)
      ? path.relative(this.rootPath, absolute).split(path.sep).join('/')
      : absolute;
    return { absolute, source };
  }

  snapshot() {
    return {
      rootPath: this.rootPath,
      production: this.production,
      security: { ...this.security, allowedExtensions: [...this.security.allowedExtensions] },
      moduleLoading: { ...this.moduleLoading },
      files: Array.from(this.cache.values(), (entry) => ({
        protocol: entry.protocol,
        file: entry.file,
        source: entry.source,
        registration: entry.registration || null,
        loadedAt: entry.loadedAt,
      })),
    };
  }
}

function normalizeEntries(entries) {
  if (Array.isArray(entries)) return entries.map(normalizeEntry);
  return Object.entries(entries || {}).map(([protocol, value]) => normalizeEntry(
    typeof value === 'string'
      ? { protocol, file: value }
      : { protocol, ...(value || {}) },
  ));
}

function normalizeEntry(entry) {
  if (!entry?.protocol || !entry?.file) {
    throw new TypeError('Route-file entries require protocol and file.');
  }
  return {
    protocol: String(entry.protocol),
    file: String(entry.file),
    required: entry.required === true,
  };
}

function normalizeExtensions(value) {
  const source = Array.isArray(value) && value.length ? value : DEFAULT_EXTENSIONS;
  return Array.from(new Set(source.map((entry) => {
    const extension = String(entry || '').trim().toLowerCase();
    return extension.startsWith('.') ? extension : `.${extension}`;
  }).filter((entry) => entry.length > 1)));
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function insideRoot(rootPath, candidate) {
  const relative = path.relative(rootPath, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function errorHeadline(error) {
  const name = String(error?.name || 'Error');
  const code = error?.code == null
    ? ''
    : ` [${String(error.code)}]`;
  const message = String(error?.message || error || 'Unknown route import error')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2_048);

  return `${name}${code}: ${message}`;
}

function describeErrorChain(error, options = {}) {
  const output = [];
  const seen = new Set();
  const maximumDepth = Math.max(1, Number(options.maxDepth) || 8);
  let current = error;

  while (current != null && output.length < maximumDepth) {
    const objectLike = (typeof current === 'object' && current !== null)
      || typeof current === 'function';

    if (objectLike && seen.has(current)) {
      output.push({
        name: 'Error',
        code: 'ERROR_CAUSE_CIRCULAR',
        message: '[Circular error cause]',
      });
      break;
    }

    if (objectLike) seen.add(current);

    const record = {
      name: String(current?.name || 'Error'),
      code: current?.code == null ? null : String(current.code),
      message: String(current?.message || current),
    };

    if (options.includeStack === true && typeof current?.stack === 'string') {
      record.stack = current.stack;
    }

    output.push(record);
    current = current?.cause;
  }

  return output;
}

export default RouteFileLoader;


