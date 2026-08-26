'use strict';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertNoSymlinkEscape, kebab, resolveService, rootOf } from '../support/index.js';
import { SdspaStudioGenerationError } from '../errors/SdspaStudioError.js';
import * as T from './SdspaTemplates.js';
import { normalizeSdspaViewFormat } from '../../core/SdspaViewFormat.js';
import { resolveSdspaArtifactPath } from './SdspaArtifactPath.js';

const ALLOWED_ROOTS = new Set(['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests']);

function slashJoin(...parts) {
  return parts
    .flat()
    .map((value) => String(value || '').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

function relativeImport(fromFile, toFile) {
  let value = path.posix.relative(
    path.posix.dirname(String(fromFile)),
    String(toFile),
  );

  if (!value.startsWith('.')) value = `./${value}`;
  return value;
}

function pageSourcePath(artifact) {
  return slashJoin(
    artifact.namespacePascalPath,
    `${artifact.leafPascal}.js`,
  );
}

function pageModuleSourcePath(artifact) {
  return slashJoin(
    artifact.namespacePascalPath,
    `${artifact.leafPascal}Module.js`,
  );
}

function namespacedClassFile(artifact, suffix = '') {
  return slashJoin(
    artifact.namespacePascalPath,
    `${artifact.leafPascal}${suffix}.js`,
  );
}

export class SdspaGenerator {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root || process.cwd());
    this.manager = options.manager || null;
    this.presets = options.presets || null;
  }

  artifact(name, options = {}) {
    return resolveSdspaArtifactPath(name, {
      namespace: options.namespace,
      flat: options.flat === true,
      limits: options.namespaceLimits,
    });
  }

  describe(kind, name, options = {}) {
    const artifact = this.artifact(name, options);
    const files = this.files(kind, name, options);

    return Object.freeze({
      ok: true,
      kind: String(kind),
      artifact: artifact.toJSON(),
      generated: Object.freeze(Object.keys(files).sort()),
    });
  }

  async make(kind, name, options = {}) {
    const artifact = this.artifact(name, options);
    const files = this.files(kind, artifact, options);

    return this._write(
      `sdspa-${kind}:${artifact.id}`,
      files,
      options,
      {
        artifact: `sdspa-${kind}`,
        kind,
        name: artifact.qualifiedPascal,
        namespace: artifact.namespaceId || null,
        recursive: artifact.nested,
        sourceName: artifact.combined,
      },
    );
  }

  files(kind, name, options = {}) {
    const artifact = name && typeof name === 'object' && name.id && name.kebabPath
      ? name
      : this.artifact(name, options);
    const ClassName = artifact.qualifiedPascal;

    if (!ClassName) {
      throw new SdspaStudioGenerationError(
        'A safe SDSPA artifact name is required.',
      );
    }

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

    selected.markdown = selected.format === 'markdown'
      || selected.format === 'docs';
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
      this._applicationFiles(files, artifact, selected, viewExtension);
    } else if (kind === 'page') {
      this._pageFiles(files, artifact, selected, viewExtension);
    } else if (kind === 'layout') {
      const layoutFile = namespacedClassFile(artifact, 'Layout');
      const layoutOptions = {
        ...selected,
        className: ClassName,
        layoutClassName: `${ClassName}Layout`,
        id: selected.id || artifact.id,
        view: selected.view || `layouts.sdspa.${artifact.viewPath}`,
        leafClassName: artifact.leafPascal,
      };
      files[`app/Sdspa/Layouts/${layoutFile}`] = T.layoutDefinitionTemplate(ClassName, layoutOptions);
      files[`resources/views/layouts/sdspa/${artifact.kebabPath}.rnv`] = T.layoutViewTemplate(ClassName, layoutOptions);
    } else if (kind === 'region') {
      files[`app/Sdspa/Regions/${namespacedClassFile(artifact)}`] = T.regionTemplate(ClassName, {
        ...selected,
        className: ClassName,
        id: selected.id || artifact.id,
        qualifiedKebab: artifact.qualifiedKebab,
        leafClassName: artifact.leafPascal,
      });
    } else if (kind === 'module') {
      const moduleFile = namespacedClassFile(artifact, 'Module');
      const moduleOptions = {
        ...selected,
        className: ClassName,
        moduleClassName: `${ClassName}Module`,
        moduleId: selected.id || artifact.id,
        modulePath: artifact.kebabPath,
        moduleSpecifier: selected.moduleSpecifier
          || `/assets/js/sdspa/app/modules/${artifact.kebabPath}.js`,
        pageId: selected.pageId || selected.id || artifact.id,
        leafClassName: artifact.leafPascal,
      };
      files[`app/Sdspa/Modules/${moduleFile}`] = T.moduleDefinitionTemplate(ClassName, moduleOptions);
      files[`resources/assets/js/sdspa/app/modules/${artifact.kebabPath}.js`] = T.browserModuleTemplate(ClassName, moduleOptions);
    } else if (kind === 'asset') {
      files[`app/Sdspa/Assets/${namespacedClassFile(artifact, 'Asset')}`] = T.assetTemplate(ClassName, {
        ...selected,
        className: ClassName,
        assetClassName: `${ClassName}Asset`,
        id: selected.id || artifact.id,
        assetPath: artifact.kebabPath,
        leafClassName: artifact.leafPascal,
      });
    } else if (kind === 'form') {
      files[`app/Sdspa/Forms/${namespacedClassFile(artifact, 'Flow')}`] = T.formTemplate(ClassName, {
        ...selected,
        className: ClassName,
        flowClassName: `${ClassName}Flow`,
        id: selected.id || artifact.id,
        action: selected.action || artifact.routePath,
        page: selected.page || selected.id || artifact.id,
        leafClassName: artifact.leafPascal,
      });
    } else if (kind === 'integration') {
      const integrationOptions = {
        ...selected,
        className: ClassName,
        id: selected.id || artifact.id,
        integrationPath: artifact.kebabPath,
        leafKebab: artifact.leafKebab,
        module: selected.module
          || `/assets/js/sdspa/app/integrations/${artifact.kebabPath}.js`,
        leafClassName: artifact.leafPascal,
      };
      files[`app/Sdspa/Integrations/${namespacedClassFile(artifact)}`] = T.integrationTemplate(ClassName, integrationOptions);
      files[`resources/assets/js/sdspa/app/integrations/${artifact.kebabPath}.js`] = T.integrationBrowserTemplate(ClassName, integrationOptions);
    } else if (kind === 'story') {
      files[`resources/sdspa/stories/pages/${artifact.kebabPath}/${kebab(selected.story || 'default')}.js`] = T.storyTemplate(ClassName, selected.story || 'default', {
        ...selected,
        className: ClassName,
        id: selected.id || artifact.id,
        subjectId: selected.subjectId || selected.id || artifact.id,
        path: selected.path || artifact.routePath,
        storyPath: artifact.kebabPath,
        leafClassName: artifact.leafPascal,
      });
    } else if (kind === 'view') {
      files[`resources/views/sdspa/pages/${artifact.kebabPath}.${viewExtension}`] = T.viewTemplate(ClassName, {
        ...selected,
        className: ClassName,
        id: selected.id || artifact.id,
        title: selected.title || artifact.title,
        leafClassName: artifact.leafPascal,
      });
    } else if (kind === 'policy') {
      files[`app/Sdspa/Policies/${namespacedClassFile(artifact)}`] = T.policyTemplate(ClassName, {
        ...selected,
        className: ClassName,
      });
    } else if (kind === 'middleware') {
      files[`app/Sdspa/Middleware/${namespacedClassFile(artifact)}`] = T.middlewareTemplate(ClassName, {
        ...selected,
        className: ClassName,
      });
    } else if (kind === 'listener') {
      files[`app/Sdspa/Listeners/${namespacedClassFile(artifact)}`] = T.listenerTemplate(ClassName, {
        ...selected,
        className: ClassName,
      });
    } else if (kind === 'test') {
      const testFile = `tests/Sdspa/Pages/${namespacedClassFile(artifact, '.test')}`;
      const pageFile = `app/Sdspa/Pages/${pageSourcePath(artifact)}`;
      files[testFile] = T.testTemplate(ClassName, {
        ...selected,
        className: ClassName,
        id: selected.id || artifact.id,
        pageImport: relativeImport(testFile, pageFile),
      });
    } else {
      throw new SdspaStudioGenerationError(
        `Unsupported SDSPA artifact kind [${kind}].`,
      );
    }

    return files;
  }

  _pageFiles(files, artifact, selected, viewExtension) {
    const ClassName = artifact.qualifiedPascal;
    const pageRelative = pageSourcePath(artifact);
    const moduleRelative = pageModuleSourcePath(artifact);
    const pageFile = `app/Sdspa/Pages/${pageRelative}`;
    const moduleFile = `app/Sdspa/Modules/${moduleRelative}`;
    const routeFile = `routes/sdspa/${artifact.kebabPath}.js`;
    const testFile = `tests/Sdspa/Pages/${slashJoin(
      artifact.namespacePascalPath,
      `${artifact.leafPascal}.test.js`,
    )}`;
    const pageId = selected.id || artifact.id;
    const pageOptions = {
      ...selected,
      className: ClassName,
      leafClassName: artifact.leafPascal,
      id: pageId,
      path: selected.path || artifact.routePath,
      view: selected.view || `sdspa.pages.${artifact.viewPath}`,
      title: selected.title || artifact.title,
      moduleName: ClassName,
      moduleClassName: `${ClassName}Module`,
      moduleId: selected.moduleId || pageId,
      modulePath: artifact.kebabPath,
      moduleImport: `#app/Sdspa/Modules/${moduleRelative}`,
      moduleSpecifier: selected.moduleSpecifier
        || `/assets/js/sdspa/app/modules/${artifact.kebabPath}.js`,
      pageImport: `#app/Sdspa/Pages/${pageRelative}`,
      routeFunctionName: `register${ClassName}SdspaRoute`,
      storyPath: artifact.kebabPath,
      pageId,
    };

    files[pageFile] = T.pageTemplate(ClassName, pageOptions);
    files[`resources/views/sdspa/pages/${artifact.kebabPath}.${viewExtension}`] = T.viewTemplate(ClassName, pageOptions);

    if (selected.withModule) {
      files[moduleFile] = T.moduleDefinitionTemplate(ClassName, pageOptions);
      files[`resources/assets/js/sdspa/app/modules/${artifact.kebabPath}.js`] = T.browserModuleTemplate(ClassName, pageOptions);
    }

    if (selected.route !== false) {
      files[routeFile] = T.routeTemplate(ClassName, pageOptions);
    }

    if (selected.story || selected.all) {
      files[`resources/sdspa/stories/pages/${artifact.kebabPath}/default.js`] = T.storyTemplate(ClassName, 'default', {
        ...pageOptions,
        subjectId: pageId,
        url: pageOptions.path,
      });
    }

    if (selected.test || selected.all) {
      files[testFile] = T.testTemplate(ClassName, {
        ...pageOptions,
        id: pageId,
        pageImport: relativeImport(testFile, pageFile),
      });
    }
  }

  _applicationFiles(files, artifact, selected, viewExtension) {
    const ClassName = artifact.qualifiedPascal;
    const appId = selected.id || artifact.id;
    const basePath = selected.basePath || artifact.routePath;
    const homePageId = `${appId}.home`;
    const homeModuleId = `${appId}.home`;
    const layoutId = selected.layoutId || appId;
    const layoutView = selected.layout || `layouts.sdspa.${artifact.viewPath}`;
    const homeView = artifact.nested
      ? `sdspa.pages.${artifact.viewPath}.home`
      : `sdspa.pages.${artifact.leafKebab}-home`;
    const homeViewPath = artifact.nested
      ? `${artifact.kebabPath}/home`
      : `${artifact.leafKebab}-home`;
    const homeModulePath = artifact.nested
      ? `${artifact.kebabPath}/home`
      : `${artifact.leafKebab}-home`;
    const homePageClass = `${ClassName}HomePage`;
    const homeModuleClass = `${ClassName}HomeModule`;
    const applicationFile = `app/Sdspa/Applications/${namespacedClassFile(artifact, 'Application')}`;
    const layoutFile = `app/Sdspa/Layouts/${namespacedClassFile(artifact, 'Layout')}`;
    const homePageRelative = artifact.nested
      ? `${artifact.pascalPath}/HomePage.js`
      : `${homePageClass}.js`;
    const homeModuleRelative = artifact.nested
      ? `${artifact.pascalPath}/HomeModule.js`
      : `${homeModuleClass}.js`;
    const homePageFile = `app/Sdspa/Pages/${homePageRelative}`;
    const homeModuleFile = `app/Sdspa/Modules/${homeModuleRelative}`;
    const routeFile = `routes/sdspa/${artifact.kebabPath}.js`;
    const testFile = `tests/Sdspa/Applications/${namespacedClassFile(artifact, 'Application.test')}`;

    const applicationOptions = {
      ...selected,
      className: ClassName,
      leafClassName: artifact.leafPascal,
      id: appId,
      basePath,
      homePageId,
      homeModuleId,
      layoutId,
      withModule: selected.withModule,
    };

    const homeOptions = {
      ...selected,
      className: homePageClass,
      leafClassName: 'HomePage',
      id: homePageId,
      path: basePath,
      view: homeView,
      layout: layoutView,
      layoutTarget: selected.layoutTarget || '#rn-layout',
      title: selected.title || `${artifact.title} Home`,
      moduleName: `${ClassName}Home`,
      moduleClassName: homeModuleClass,
      moduleId: homeModuleId,
      modulePath: homeModulePath,
      moduleImport: `#app/Sdspa/Modules/${homeModuleRelative}`,
      moduleSpecifier: selected.moduleSpecifier
        || `/assets/js/sdspa/app/modules/${homeModulePath}.js`,
      pageImport: `#app/Sdspa/Pages/${homePageRelative}`,
      routeFunctionName: `register${homePageClass}SdspaRoute`,
      pageId: homePageId,
      storyPath: artifact.kebabPath,
    };

    const layoutOptions = {
      ...selected,
      className: ClassName,
      layoutClassName: `${ClassName}Layout`,
      leafClassName: artifact.leafPascal,
      id: layoutId,
      view: layoutView,
      compatibilityKey: `${layoutId}:v1`,
    };

    files[applicationFile] = T.applicationTemplate(ClassName, applicationOptions);
    files[homePageFile] = T.pageTemplate(homePageClass, homeOptions);
    files[layoutFile] = T.layoutDefinitionTemplate(ClassName, layoutOptions);

    if (selected.withModule) {
      files[homeModuleFile] = T.moduleDefinitionTemplate(`${ClassName}Home`, homeOptions);
      files[`resources/assets/js/sdspa/app/modules/${homeModulePath}.js`] = T.browserModuleTemplate(homePageClass, homeOptions);
    }

    files[`resources/views/layouts/sdspa/${artifact.kebabPath}.rnv`] = T.layoutViewTemplate(ClassName, layoutOptions);
    files[`resources/views/sdspa/pages/${homeViewPath}.${viewExtension}`] = T.viewTemplate(homePageClass, homeOptions);
    files[routeFile] = T.routeTemplate(homePageClass, homeOptions);
    files[`resources/sdspa/stories/applications/${artifact.kebabPath}/default.js`] = T.storyTemplate(homePageClass, 'default', {
      ...homeOptions,
      subjectId: homePageId,
      url: basePath,
    });
    files[testFile] = T.testTemplate(homePageClass, {
      ...homeOptions,
      id: homePageId,
      pageImport: relativeImport(testFile, homePageFile),
    });

    for (const integration of selected.integrations || []) {
      Object.assign(
        files,
        this.files('integration', integration, {
          runtime: kebab(integration).replace(/-sdspa-integration$/, ''),
        }),
      );
    }
  }

  async _write(planName, files, options, metadata) {
    const manager = this._manager();
    const plan = manager.plan({
      name: planName,
      metadata: {
        generator: 'rawnode.sdspa.studio',
        schemaVersion: 5,
        ...metadata,
      },
    });

    for (const [relative, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      const target = path.resolve(this.root, relative);
      const rel = path.relative(this.root, target);

      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new SdspaStudioGenerationError(
          'Generation target escapes application root.',
        );
      }

      const first = rel.split(path.sep)[0];
      if (!ALLOWED_ROOTS.has(first)) {
        throw new SdspaStudioGenerationError(
          `Generation target root [${first}] is not allowed.`,
        );
      }

      await assertNoSymlinkEscape(this.root, target);
      manager.write(
        plan,
        rel.split(path.sep).join('/'),
        content,
        { overwrite: options.force === true, mode: 0o644 },
      );
    }

    const result = await plan.execute({
      dryRun: options.dryRun === true,
      diff: options.diff !== false,
    });

    return Object.freeze({
      ...result,
      artifact: metadata.artifact,
      generated: Object.keys(files).sort(),
    });
  }

  _manager() {
    if (this.manager) return this.manager;
    this.manager = resolveService(
      this.app,
      ['console.generation', 'generation.manager'],
      null,
    ) || new PrimitiveGenerationManager({ root: this.root });
    return this.manager;
  }
}

class PrimitiveGenerationManager { constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); } plan(options = {}) { return new PrimitivePlan({ root: this.root, ...options }); } write(plan, relative, content, options = {}) { plan.write(relative, content, options); return plan; } }
class PrimitivePlan {
  constructor(options = {}) { this.root = options.root; this.name = options.name || 'sdspa-generation'; this.metadata = options.metadata || {}; this.operations = []; }
  write(relative, content, options = {}) { const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.'); const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`); this.operations.push({ target, relative: rel.split(path.sep).join('/'), content: String(content), options }); }
  async execute(options = {}) { const inspected = []; for (const operation of this.operations) { let before = null; try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; } if (before != null && before !== operation.content && operation.options.overwrite !== true) throw new SdspaStudioGenerationError(`SDSPA target already exists: ${operation.relative}`); inspected.push({ relative: operation.relative, action: before == null ? 'create' : before === operation.content ? 'unchanged' : 'replace', bytes: Buffer.byteLength(operation.content) }); } if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected }); const completed = []; try { for (const operation of this.operations) { const entry = inspected.find((item) => item.relative === operation.relative); if (entry.action === 'unchanged') continue; const before = await readFile(operation.target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error)); await atomicWrite(operation.target, operation.content); completed.push({ ...operation, before }); } } catch (error) { for (const operation of completed.reverse()) { if (operation.before == null) await rm(operation.target, { force: true }); else await atomicWrite(operation.target, operation.before); } throw error; } return Object.freeze({ ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected, transactionId: `primitive-${Date.now()}-${randomUUID().slice(0, 8)}` }); }
}
async function atomicWrite(target, content) { await mkdir(path.dirname(target), { recursive: true }); const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`; const handle = await open(temporary, 'wx', 0o644); try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); } await rename(temporary, target); }
export default SdspaGenerator;

