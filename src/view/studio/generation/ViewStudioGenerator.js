'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  assertNoSymlinkEscape,
  resolveInside,
  rootOf,
  sha256,
  writeAtomic,
} from '../support/index.js';

import * as templates
  from './ViewStudioTemplates.js';

function className(
  name,
  suffix = '',
) {
  return (
    String(name)
      .replace(
        /[^A-Za-z0-9]+/g,
        ' ',
      )
      .trim()
      .split(/\s+/)
      .map(
        (part) => (
          part[0]?.toUpperCase()
          + part.slice(1)
        ),
      )
      .join('')
    + suffix
  );
}

function slug(name) {
  return String(name)
    .replace(
      /([a-z0-9])([A-Z])/g,
      '$1-$2',
    )
    .replace(
      /[^A-Za-z0-9]+/g,
      '-',
    )
    .replace(
      /^-+|-+$/g,
      '',
    )
    .toLowerCase();
}

export class ViewStudioGenerator {
  constructor(options = {}) {
    this.app =
      options.app || null;

    this.root =
      path.resolve(
        options.root
        || rootOf(this.app),
      );

    this.allowedRoots =
      new Set(
        options.allowedRoots
        || [
          'app',
          'src',
          'config',
          'resources',
          'routes',
          'database',
          'storage',
          'tests',
          'types',
        ],
      );
  }

  target(relative) {
    const normalized =
      String(relative)
        .replaceAll('\\', '/')
        .replace(/^\/+/, '');

    const first =
      normalized.split('/')[0];

    if (
      !this.allowedRoots.has(first)
    ) {
      throw new Error(
        `Generation target root [${first}] is not allowed.`,
      );
    }

    return resolveInside(
      this.root,
      normalized,
      'View Studio generation target',
    );
  }

  artifact(
    kind,
    name,
    options = {},
  ) {
    const base =
      className(name);

    const id =
      slug(name);

    const format =
      options.format || 'rnv';

    const extension =
      format === 'markdown'
      || format === 'docs'
        ? 'md'
        : 'rnv';

    const artifacts = {
      view: {
        path:
          `app/View/Views/${base}View.js`,
        content:
          templates.viewTemplate(
            name,
            options,
          ),
      },

      layout: {
        path:
          `app/View/Layouts/${base}Layout.js`,
        content:
          templates.layoutTemplate(
            name,
            options,
          ),
      },

      component: {
        path:
          `app/View/Components/${base}Component.js`,
        content:
          templates.componentTemplate(
            name,
            options,
          ),
      },

      partial: {
        path:
          `app/View/Partials/${base}Partial.js`,
        content:
          templates.partialTemplate(
            name,
            options,
          ),
      },

      macro: {
        path:
          `app/View/Macros/${base}Macros.js`,
        content:
          templates.macroTemplate(name),
      },

      helper: {
        path:
          `app/View/Helpers/${base}Helper.js`,
        content:
          templates.helperTemplate(name),
      },

      filter: {
        path:
          `app/View/Filters/${base}Filter.js`,
        content:
          templates.filterTemplate(name),
      },

      directive: {
        path:
          `app/View/Directives/${base}Directive.js`,
        content:
          templates.directiveTemplate(name),
      },

      global: {
        path:
          `app/View/Globals/${base}Globals.js`,
        content:
          templates.globalTemplate(name),
      },

      composer: {
        path:
          `app/View/Composers/${base}Composer.js`,
        content:
          templates.composerTemplate(name),
      },

      creator: {
        path:
          `app/View/Creators/${base}Creator.js`,
        content:
          templates.creatorTemplate(name),
      },

      namespace: {
        path:
          `app/View/Namespaces/${base}Namespace.js`,
        content:
          templates.namespaceTemplate(name),
      },

      theme: {
        path:
          `app/View/Themes/${base}Theme.js`,
        content:
          templates.themeTemplate(name),
      },

      tenant: {
        path:
          `app/View/Tenants/${base}TenantViews.js`,
        content:
          templates.tenantTemplate(name),
      },

      'markdown-extension': {
        path:
          `app/View/Markdown/Extensions/${base}Extension.js`,
        content:
          templates.markdownExtensionTemplate(
            name,
          ),
      },

      'markdown-transform': {
        path:
          `app/View/Markdown/Transforms/${base}Transform.js`,
        content:
          templates.markdownTransformTemplate(
            name,
          ),
      },

      universal: {
        path:
          `app/View/Universal/Views/${base}UniversalView.js`,
        content:
          templates.universalTemplate(
            name,
            options,
          ),
      },

      island: {
        path:
          `app/View/Universal/Islands/${base}Island.js`,
        content:
          templates.islandTemplate(name),
      },

      companion: {
        path:
          `app/View/Universal/Companions/${base}Companion.js`,
        content:
          templates.companionTemplate(name),
      },

      story: {
        path:
          `resources/view-studio/stories/${id}/${slug(options.state || 'default')}.js`,
        content:
          templates.storyTemplate(
            name,
            options.state || 'default',
          ),
      },

      integration: {
        path:
          `app/View/Integrations/${base}ViewIntegration.js`,
        content:
          templates.integrationTemplate(name),
      },

      test: {
        path:
          `tests/View/${base}/${base}View.test.js`,
        content:
          templates.testTemplate(name),
      },

      'view-source': {
        path:
          `resources/views/pages/${id}.${extension}`,
        content:
          templates.viewSourceTemplate(
            name,
            options,
          ),
      },

      'layout-source': {
        path:
          `resources/views/layouts/${id}.rnv`,
        content:
          templates.layoutSourceTemplate(
            name,
          ),
      },

      'component-source': {
        path:
          `resources/views/components/${id}.rnv`,
        content:
          templates.componentSourceTemplate(
            name,
          ),
      },
    };

    const artifact =
      artifacts[kind];

    if (!artifact) {
      throw new Error(
        `Unsupported View Studio generator [${kind}].`,
      );
    }

    return artifact;
  }

  featureArtifacts(
    name,
    options = {},
  ) {
    return [
      this.artifact(
        'view',
        name,
        options,
      ),

      this.artifact(
        'view-source',
        name,
        options,
      ),

      this.artifact(
        'layout',
        name,
        options,
      ),

      this.artifact(
        'layout-source',
        name,
        options,
      ),

      this.artifact(
        'component',
        `${name}Navigation`,
        options,
      ),

      this.artifact(
        'component-source',
        `${name}Navigation`,
        options,
      ),

      this.artifact(
        'composer',
        name,
        options,
      ),

      this.artifact(
        'helper',
        name,
        options,
      ),

      this.artifact(
        'story',
        name,
        options,
      ),

      this.artifact(
        'test',
        name,
        options,
      ),
    ];
  }

  async plan(
    kind,
    name,
    options = {},
  ) {
    const artifacts =
      kind === 'feature'
        ? this.featureArtifacts(
            name,
            options,
          )
        : [
            this.artifact(
              kind,
              name,
              options,
            ),
          ];

    const files = [];

    for (const artifact of artifacts) {
      const absolute =
        this.target(
          artifact.path,
        );

      await assertNoSymlinkEscape(
        this.root,
        absolute,
      );

      let current = null;

      try {
        current =
          await fs.readFile(
            absolute,
            'utf8',
          );
      } catch (error) {
        if (
          error?.code !== 'ENOENT'
        ) {
          throw error;
        }
      }

      const status =
        current === null
          ? 'create'
          : current
            === artifact.content
            ? 'unchanged'
            : options.force
              ? 'replace'
              : 'conflict';

      files.push({
        path:
          artifact.path,

        absolute,

        content:
          artifact.content,

        status,

        currentHash:
          current === null
            ? null
            : sha256(current),

        nextHash:
          sha256(
            artifact.content,
          ),

        current:
          options.diff
            ? current
            : undefined,

        next:
          options.diff
            ? artifact.content
            : undefined,
      });
    }

    return {
      schemaVersion: 1,
      operation: 'generate',
      artifact: kind,
      name:
        String(name),
      dryRun:
        options.dryRun === true,
      files,
      conflicts:
        files
          .filter(
            (file) => (
              file.status
              === 'conflict'
            ),
          )
          .map(
            (file) => file.path,
          ),
    };
  }

  async apply(plan) {
    if (plan.conflicts.length) {
      throw new Error(
        `View generation conflicts: ${plan.conflicts.join(', ')}`,
      );
    }

    const writes = [];

    try {
      for (const file of plan.files) {
        if (
          file.status
          === 'unchanged'
        ) {
          continue;
        }

        let backup = null;

        try {
          backup =
            await fs.readFile(
              file.absolute,
            );
        } catch (error) {
          if (
            error?.code !== 'ENOENT'
          ) {
            throw error;
          }
        }

        writes.push({
          file,
          backup,
        });

        await writeAtomic(
          file.absolute,
          file.content,
          {
            mode: 0o644,
          },
        );
      }

      return {
        ...plan,
        applied: true,
        written:
          writes.map(
            (entry) => (
              entry.file.path
            ),
          ),
      };
    } catch (error) {
      for (
        const entry
        of writes.reverse()
      ) {
        if (
          entry.backup === null
        ) {
          await fs.rm(
            entry.file.absolute,
            {
              force: true,
            },
          );
        } else {
          await writeAtomic(
            entry.file.absolute,
            entry.backup,
            {
              mode: 0o644,
            },
          );
        }
      }

      throw error;
    }
  }

  async generate(
    kind,
    name,
    options = {},
  ) {
    const plan =
      await this.plan(
        kind,
        name,
        options,
      );

    return options.dryRun === true
      ? plan
      : this.apply(plan);
  }
}

export default ViewStudioGenerator;
