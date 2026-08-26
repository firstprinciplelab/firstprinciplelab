'use strict';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertNoSymlinkEscape, kebab, pascal, resolveService, rootOf } from '../support/index.js';
import { SdspaStudioGenerationError } from '../errors/SdspaStudioError.js';
import * as T from './SdspaTemplates.js';
import { normalizeSdspaViewFormat } from '../../core/SdspaViewFormat.js';

const ALLOWED_ROOTS = new Set(['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests']);

export class SdspaGenerator {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root || process.cwd()); this.manager = options.manager || null; this.presets = options.presets || null; }

  async make(kind, name, options = {}) {
    const files = this.files(kind, name, options);
    return this._write(`sdspa-${kind}:${kebab(name)}`, files, options, { artifact: `sdspa-${kind}`, kind, name: pascal(name) });
  }

  files(kind, name, options = {}) {
    const ClassName = pascal(name); const key = kebab(name); if (!ClassName) throw new SdspaStudioGenerationError('A safe SDSPA artifact name is required.');
    const preset = this.presets?.get?.(options.preset || 'blank') || {};
    const supplied = { ...preset, ...options };
    const selected = {
      ...supplied,
      format: normalizeSdspaViewFormat(
        supplied.format
          || (supplied.docs ? 'docs' : supplied.markdown ? 'markdown' : 'rnv'),
        { allowAuto: false, fallback: 'rnv', field: 'format' },
      ),
    };
    selected.markdown = selected.format === 'markdown' || selected.format === 'docs';
    selected.target = selected.target || '#app';
    selected.layoutTarget = selected.layoutTarget
      || T.inferSdspaLayoutTarget(selected.layout || 'layouts.sdspa.app');
    selected.withModule = selected.withModule !== false
      && selected.withoutModule !== true
      && selected.noModule !== true
      && selected.browserModule !== false;
    const viewExtension = selected.markdown ? 'md' : 'rnv';
    const files = {};
    if (kind === 'application' || kind === 'app') {
      const homePageName = `${ClassName}HomePage`;
      const homeModuleName = `${ClassName}Home`;
      const homeOptions = {
        ...selected,
        id: `${key}.home`,
        path: selected.basePath || `/${key}`,
        view: `sdspa.pages.${key}-home`,
        layout: `layouts.sdspa.${key}`,
        layoutTarget: '#rn-layout',
        moduleName: homeModuleName,
      };
      files[`app/Sdspa/Applications/${ClassName}Application.js`] = T.applicationTemplate(ClassName, selected);
      files[`app/Sdspa/Pages/${ClassName}HomePage.js`] = T.pageTemplate(homePageName, homeOptions);
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, selected);
      if (selected.withModule) {
        files[`app/Sdspa/Modules/${ClassName}HomeModule.js`] = T.moduleDefinitionTemplate(homeModuleName, homeOptions);
        files[`resources/assets/js/sdspa/app/modules/${key}-home.js`] = T.browserModuleTemplate(homeModuleName);
      }
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
      files[`resources/views/sdspa/pages/${key}-home.${viewExtension}`] = T.viewTemplate(homeModuleName, homeOptions);
      files[`routes/sdspa/${key}.js`] = T.routeTemplate(homePageName, homeOptions);
      files[`resources/sdspa/stories/applications/${key}/default.js`] = T.storyTemplate(homePageName, 'default', { ...homeOptions, subjectId: `${key}.home`, url: homeOptions.path });
      files[`tests/Sdspa/Applications/${ClassName}Application.test.js`] = T.testTemplate(homePageName, { id: `${key}.home` });
      for (const integration of selected.integrations || []) Object.assign(files, this.files('integration', integration, { runtime: kebab(integration).replace(/-sdspa-integration$/, '') }));
    } else if (kind === 'page') {
      const pageOptions = { ...selected, moduleName: ClassName };
      files[`app/Sdspa/Pages/${ClassName}.js`] = T.pageTemplate(ClassName, pageOptions);
      files[`resources/views/sdspa/pages/${key}.${viewExtension}`] = T.viewTemplate(ClassName, pageOptions);
      if (selected.withModule) {
        files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, pageOptions);
        files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName);
      }
      if (selected.route !== false) files[`routes/sdspa/${key}.js`] = T.routeTemplate(ClassName, pageOptions);
      if (selected.story || selected.all) files[`resources/sdspa/stories/pages/${key}/default.js`] = T.storyTemplate(ClassName, 'default', { ...pageOptions, subjectId: selected.id || key, url: selected.path || `/${key}` });
      if (selected.test || selected.all) files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName, { id: selected.id || key });
    } else if (kind === 'layout') {
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, selected);
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
    } else if (kind === 'region') files[`app/Sdspa/Regions/${ClassName}.js`] = T.regionTemplate(ClassName, selected);
    else if (kind === 'module') { files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName); }
    else if (kind === 'asset') files[`app/Sdspa/Assets/${ClassName}Asset.js`] = T.assetTemplate(ClassName, selected);
    else if (kind === 'form') files[`app/Sdspa/Forms/${ClassName}Flow.js`] = T.formTemplate(ClassName, selected);
    else if (kind === 'integration') { files[`app/Sdspa/Integrations/${ClassName}.js`] = T.integrationTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/integrations/${key}.js`] = T.integrationBrowserTemplate(ClassName, selected); }
    else if (kind === 'story') files[`resources/sdspa/stories/pages/${key}/${kebab(selected.story || 'default')}.js`] = T.storyTemplate(ClassName, selected.story || 'default', selected);
    else if (kind === 'view') files[`resources/views/sdspa/pages/${key}.${viewExtension}`] = T.viewTemplate(ClassName, selected);
    else if (kind === 'policy') files[`app/Sdspa/Policies/${ClassName}.js`] = T.policyTemplate(ClassName);
    else if (kind === 'middleware') files[`app/Sdspa/Middleware/${ClassName}.js`] = T.middlewareTemplate(ClassName);
    else if (kind === 'listener') files[`app/Sdspa/Listeners/${ClassName}.js`] = T.listenerTemplate(ClassName);
    else if (kind === 'test') files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName);
    else throw new SdspaStudioGenerationError(`Unsupported SDSPA artifact kind [${kind}].`);
    return files;
  }

  async _write(planName, files, options, metadata) {
    const manager = this._manager(); const plan = manager.plan({ name: planName, metadata: { generator: 'rawnode.sdspa.studio', schemaVersion: 4, ...metadata } });
    for (const [relative, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.');
      const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`);
      await assertNoSymlinkEscape(this.root, target);
      manager.write(plan, rel.split(path.sep).join('/'), content, { overwrite: options.force === true, mode: 0o644 });
    }
    const result = await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    return Object.freeze({ ...result, artifact: metadata.artifact, generated: Object.keys(files).sort() });
  }
  _manager() { if (this.manager) return this.manager; this.manager = resolveService(this.app, ['console.generation', 'generation.manager'], null) || new PrimitiveGenerationManager({ root: this.root }); return this.manager; }
}

class PrimitiveGenerationManager { constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); } plan(options = {}) { return new PrimitivePlan({ root: this.root, ...options }); } write(plan, relative, content, options = {}) { plan.write(relative, content, options); return plan; } }
class PrimitivePlan {
  constructor(options = {}) { this.root = options.root; this.name = options.name || 'sdspa-generation'; this.metadata = options.metadata || {}; this.operations = []; }
  write(relative, content, options = {}) { const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.'); const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`); this.operations.push({ target, relative: rel.split(path.sep).join('/'), content: String(content), options }); }
  async execute(options = {}) { const inspected = []; for (const operation of this.operations) { let before = null; try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; } if (before != null && before !== operation.content && operation.options.overwrite !== true) throw new SdspaStudioGenerationError(`SDSPA target already exists: ${operation.relative}`); inspected.push({ relative: operation.relative, action: before == null ? 'create' : before === operation.content ? 'unchanged' : 'replace', bytes: Buffer.byteLength(operation.content) }); } if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected }); const completed = []; try { for (const operation of this.operations) { const entry = inspected.find((item) => item.relative === operation.relative); if (entry.action === 'unchanged') continue; const before = await readFile(operation.target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error)); await atomicWrite(operation.target, operation.content); completed.push({ ...operation, before }); } } catch (error) { for (const operation of completed.reverse()) { if (operation.before == null) await rm(operation.target, { force: true }); else await atomicWrite(operation.target, operation.before); } throw error; } return Object.freeze({ ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected, transactionId: `primitive-${Date.now()}-${randomUUID().slice(0, 8)}` }); }
}
async function atomicWrite(target, content) { await mkdir(path.dirname(target), { recursive: true }); const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`; const handle = await open(temporary, 'wx', 0o644); try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); } await rename(temporary, target); }
export default SdspaGenerator;
