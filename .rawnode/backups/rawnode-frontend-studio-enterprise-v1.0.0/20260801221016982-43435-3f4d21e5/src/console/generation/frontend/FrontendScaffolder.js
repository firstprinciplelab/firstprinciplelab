'use strict';

import path from 'node:path';
import { FrontendFilesystem } from './FrontendFilesystem.js';
import { normalizeFrontendName } from './FrontendNaming.js';
import { architectureTemplates, artifactPath, artifactTemplate } from './FrontendTemplates.js';
import { buildFrontendManifest, renderFrontendManifestModule } from './FrontendManifest.js';
import { diagnoseFrontend } from './FrontendDoctor.js';
import { booleanOption, normalizeFrontendInvocation, option } from './FrontendInvocation.js';

const ARTIFACTS = new Set([
  'controller', 'model', 'store', 'router', 'route', 'view', 'page', 'layout',
  'component', 'create-component', 'functional-component', 'web-component',
  'island', 'resource', 'service', 'repository', 'middleware', 'policy', 'form',
  'transport', 'plugin', 'test', 'companion', 'realtime-component',
]);

export async function runFrontendOperation(definition, methodArgs = [], instance = null) {
  const invocation = normalizeFrontendInvocation(definition.name, methodArgs, instance);
  const root = path.resolve(String(option(invocation, 'root', process.cwd())));
  const dryRun = booleanOption(invocation, 'dryRun', false);
  const force = booleanOption(invocation, 'force', false);
  const fs = new FrontendFilesystem({ root, dryRun, force, logger: invocation.logger });
  const operation = definition.operation || 'generate';

  let result;
  if (operation === 'install') result = await installFrontendArchitecture(fs, invocation);
  else if (operation === 'doctor') result = await runDoctor(root, invocation);
  else if (operation === 'manifest') result = await generateManifest(fs, invocation);
  else if (operation === 'routes') result = await inspectRoutes(root, invocation);
  else if (operation === 'list') result = listFrontendCommands();
  else if (operation === 'clean') result = await cleanFrontendCaches(fs);
  else if (operation === 'optimize') result = await optimizeFrontend(fs, invocation);
  else if (operation === 'feature') result = await generateFeature(fs, invocation);
  else result = await generateArtifact(fs, definition.artifact, invocation);

  reportResult(result, invocation.logger, dryRun);
  return result;
}

export async function installFrontendArchitecture(fs, invocation) {
  const templates = architectureTemplates({ basePath: option(invocation, 'path', '/app') });
  const operations = [];
  for (const [relative, content] of Object.entries(templates).sort(([a], [b]) => a.localeCompare(b))) {
    operations.push(await fs.write(relative, content));
  }
  await installImportMapAliases(fs);
  return Object.freeze({ ok: true, operation: 'install', ...fs.snapshot(), generated: operations.length });
}

export async function generateArtifact(fs, kind, invocation) {
  if (!ARTIFACTS.has(kind)) throw new Error(`Unknown frontend artifact kind: ${kind}`);
  const rawName = invocation.positionals[0] || option(invocation, 'name');
  const name = normalizeFrontendName(rawName);
  const style = option(invocation, 'style', kind === 'component' ? 'reactive' : undefined);
  const realtime = option(invocation, 'realtime', 'live');
  const relative = artifactPath(kind, name, { style, realtime });
  const content = artifactTemplate(kind, name, { style, realtime });
  const operation = await fs.write(relative, content);
  return Object.freeze({ ok: true, operation: 'generate', kind, name, file: relative, fileOperation: operation, ...fs.snapshot() });
}

export async function generateFeature(fs, invocation) {
  const name = normalizeFrontendName(invocation.positionals[0] || option(invocation, 'name'));
  const root = `resources/assets/js/app/features/${name.pathName}`;
  const files = {
    [`${root}/index.js`]: featureIndex(name),
    [`${root}/routes.js`]: artifactTemplate('route', name),
    [`${root}/${name.className}Controller.js`]: artifactTemplate('controller', name),
    [`${root}/${name.className}.js`]: artifactTemplate('model', name),
    [`${root}/${name.camelName}Store.js`]: artifactTemplate('store', name),
    [`${root}/views/index.js`]: artifactTemplate('view', name),
    [`${root}/components/${name.className}Card.js`]: artifactTemplate('component', { ...name, className: `${name.className}Card`, kebabName: `${name.kebabName}-card` }, { style: 'reactive' }),
    [`tests/frontend/features/${name.pathName}.test.js`]: artifactTemplate('test', name),
  };
  for (const [relative, content] of Object.entries(files)) await fs.write(relative, content);
  return Object.freeze({ ok: true, operation: 'feature', name, generated: Object.keys(files), ...fs.snapshot() });
}

async function generateManifest(fs, invocation) {
  const manifest = await buildFrontendManifest(fs.root, {
    maxFiles: Number(option(invocation, 'maxFiles', 20000)),
    maxBytes: Number(option(invocation, 'maxBytes', 1024 * 1024)),
  });
  await fs.write('resources/assets/js/app/manifest.js', renderFrontendManifestModule(manifest), { force: true });
  await fs.write('storage/framework/frontend/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`, { force: true });
  return Object.freeze({ ok: true, operation: 'manifest', manifest, ...fs.snapshot() });
}

async function optimizeFrontend(fs, invocation) {
  const manifestResult = await generateManifest(fs, invocation);
  return Object.freeze({ ok: true, operation: 'optimize', manifest: manifestResult.manifest, ...fs.snapshot() });
}

async function cleanFrontendCaches(fs) {
  await fs.remove('storage/framework/frontend');
  return Object.freeze({ ok: true, operation: 'clean', ...fs.snapshot() });
}

async function runDoctor(root) {
  return diagnoseFrontend(root);
}

async function inspectRoutes(root) {
  const manifest = await buildFrontendManifest(root);
  return Object.freeze({ ok: true, operation: 'routes', routes: manifest.routes });
}

async function installImportMapAliases(fs) {
  const target = 'config/importmap.js';
  const source = await fs.read(target, null);
  const marker = 'RawNode Frontend Enterprise aliases';
  const aliases = `\n  // ${marker}\n  '#frontend': '/assets/js/app/index.js',\n  '#frontend/': '/assets/js/app/',\n  '#mvc': '/assets/js/reactive/core/mvc.js',\n  '#reactive/component': '/assets/js/reactive/component/index.js',\n  '#reactive/component/': '/assets/js/reactive/component/',\n  '#reactive/component/client': '/assets/js/reactive/component/client/index.js',\n  '#reactive/data': '/assets/js/reactive/data/index.js',\n`;
  if (source == null) {
    await fs.write('config/importmap.frontend.additions.js', `'use strict';\n\nexport const imports = Object.freeze({${aliases}});\nexport default imports;\n`);
    return;
  }
  if (source.includes(marker)) return;
  const patterns = [/(export\s+const\s+imports\s*=\s*\{)/, /(const\s+imports\s*=\s*\{)/, /(imports\s*:\s*\{)/];
  const pattern = patterns.find((candidate) => candidate.test(source));
  if (!pattern) {
    await fs.write('config/importmap.frontend.additions.js', `'use strict';\n\nexport const imports = Object.freeze({${aliases}});\nexport default imports;\n`);
    return;
  }
  const updated = source.replace(pattern, (match) => `${match}${aliases}`);
  await fs.write(target, updated, { force: true });
}

function featureIndex(name) {
  return `'use strict';\n\nimport { define${name.className}Routes } from './routes.js';\n\nexport async function register({ runtime, store } = {}) {\n  runtime?.provide?.('feature.${name.dottedName}', Object.freeze({ store }));\n  return define${name.className}Routes;\n}\n\nexport default Object.freeze({ name: '${name.dottedName}', register });\n`;
}

function listFrontendCommands() {
  return Object.freeze({ ok: true, operation: 'list', artifacts: Object.freeze([...ARTIFACTS].sort()) });
}

function reportResult(result, logger, dryRun) {
  if (!result) return;
  const prefix = dryRun ? '[dry-run] ' : '';
  if (result.file) logger.success(`${prefix}${result.fileOperation?.type || 'generate'}: ${result.file}`);
  else if (result.operation === 'install') logger.success(`${prefix}Frontend architecture planned: ${result.generated} files.`);
  else if (result.operation === 'doctor') {
    for (const check of result.checks || []) logger[check.ok ? 'success' : check.severity === 'warning' ? 'warn' : 'error'](`${check.ok ? 'OK' : 'FAIL'} ${check.name}`);
  } else logger.info(`${prefix}Frontend ${result.operation || 'operation'} completed.`);
}
