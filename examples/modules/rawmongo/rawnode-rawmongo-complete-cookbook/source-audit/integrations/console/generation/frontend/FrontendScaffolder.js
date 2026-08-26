'use strict';

import path from 'node:path';
import { FrontendGenerator } from '../../../frontend/studio/generation/FrontendGenerator.js';
import { parseBool, safeResolve } from '../../../frontend/studio/support/index.js';

export async function runFrontendOperation(definition, methodArgs = [], instance = null) {
  const invocation = normalize(definition, methodArgs, instance);
  const app = invocation.app;
  const studio = safeResolve(app, 'frontend.studio');
  const generator = studio?.generator || new FrontendGenerator({ app, root: invocation.root });
  const options = { ...invocation.options, dryRun: invocation.dryRun, diff: invocation.diff, force: invocation.force };
  switch (definition.operation || 'generate') {
    case 'install': return generator.install({ name: invocation.name || 'Main', ...options });
    case 'feature': return generator.makeFeature(invocation.name, options);
    case 'doctor': return studio ? studio.doctor(options) : { ok: false, code: 'FRONTEND_STUDIO_UNAVAILABLE' };
    case 'manifest': return studio ? studio.buildManifest({ write: true, refresh: true }) : { ok: false, code: 'FRONTEND_STUDIO_UNAVAILABLE' };
    case 'routes': return studio ? { ok: true, routes: await studio.list('routes') } : { ok: false, code: 'FRONTEND_STUDIO_UNAVAILABLE' };
    case 'list': return studio ? studio.catalog() : { ok: true, artifacts: [] };
    case 'clean': return studio ? studio.clear() : { ok: true, cleared: [] };
    case 'optimize': return studio ? studio.optimize() : { ok: false, code: 'FRONTEND_STUDIO_UNAVAILABLE' };
    default: return generator.makeArtifact(definition.artifact || 'component', invocation.name, options);
  }
}

export async function installFrontendArchitecture(_fs, invocation = {}) { return runFrontendOperation({ operation: 'install', name: 'frontend:install' }, [invocation], invocation); }
export async function generateArtifact(_fs, kind, invocation = {}) { return runFrontendOperation({ operation: 'generate', artifact: kind, name: `make:frontend-${kind}` }, [invocation], invocation); }
export async function generateFeature(_fs, invocation = {}) { return runFrontendOperation({ operation: 'feature', name: 'make:frontend-feature' }, [invocation], invocation); }

function normalize(definition, args, instance) {
  const input = args.find((value) => value?.input)?.input || instance?.input || null;
  const positionals = args.flatMap((value) => Array.isArray(value) ? value : []).filter((value) => typeof value === 'string' && !value.startsWith('--'));
  const options = Object.create(null);
  for (const value of args) if (value && typeof value === 'object' && !Array.isArray(value) && !value.input) Object.assign(options, value);
  const name = input?.argument?.('name') || positionals[0] || options.name || instance?.argv?.()?.[0] || null;
  const root = path.resolve(options.root || instance?.app?.rootPath || process.cwd());
  return { app: instance?.app || instance?.application || null, input, root, name, options, dryRun: parseBool(input?.option?.('dry-run', options.dryRun), false), diff: parseBool(input?.option?.('diff', options.diff), true), force: parseBool(input?.option?.('force', options.force), false) };
}
export default runFrontendOperation;
