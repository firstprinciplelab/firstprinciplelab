'use strict';

import path from 'node:path';

import {
  importFresh,
  resolveInside,
  rootOf,
  walkFiles,
} from '../support/index.js';

function definitionFromModule(
  module,
) {
  return [
    module?.default,
    ...Object.values(module || {}),
  ].find(
    (candidate) => (
      typeof candidate === 'function'
      && typeof candidate.describe
        === 'function'
    ),
  ) || null;
}

export class ViewDefinitionRegistry {
  constructor(options = {}) {
    this.app =
      options.app || null;

    this.root =
      path.resolve(
        options.root
        || rootOf(this.app),
      );

    this.paths =
      [
        ...new Set(
          (
            options.paths
            || [
              'app/View',
              'resources/view-studio/stories',
              'resources/view-studio/fixtures',
            ]
          )
            .map(
              (entry) => (
                resolveInside(
                  this.root,
                  entry,
                  'View Studio discovery path',
                )
              ),
            ),
        ),
      ];

    this.maxDefinitions =
      Math.max(
        1,
        Number(options.maxDefinitions)
          || 10_000,
      );

    this.entries =
      new Map();

    this.revision = 0;
    this.discovered = false;
  }

  register(
    input,
    options = {},
  ) {
    const contract =
      typeof input?.describe
      === 'function'
        ? input.describe()
        : input;

    if (
      !contract?.kind
      || !contract?.id
    ) {
      throw new TypeError(
        'View definition requires kind and id.',
      );
    }

    const key =
      `${contract.kind}:${contract.id}`;

    if (
      this.entries.has(key)
      && options.replace !== true
    ) {
      throw new Error(
        `View definition [${key}] is already registered.`,
      );
    }

    if (
      !this.entries.has(key)
      && this.entries.size
        >= this.maxDefinitions
    ) {
      throw new RangeError(
        `View definitions exceed ${this.maxDefinitions}.`,
      );
    }

    this.entries.set(
      key,
      contract,
    );

    this.revision += 1;

    return contract;
  }

  unregister(
    kind,
    id,
  ) {
    const removed =
      this.entries.delete(
        `${kind}:${id}`,
      );

    if (removed) {
      this.revision += 1;
    }

    return removed;
  }

  get(
    id,
    kind = null,
  ) {
    const normalized =
      String(id || '').trim();

    if (!normalized) {
      return null;
    }

    if (kind) {
      return this.entries.get(
        `${kind}:${normalized}`,
      ) || null;
    }

    const matches =
      [...this.entries.values()]
        .filter(
          (entry) => (
            entry.id === normalized
          ),
        );

    return matches.length === 1
      ? matches[0]
      : null;
  }

  require(
    id,
    kind = null,
  ) {
    const value =
      this.get(id, kind);

    if (!value) {
      throw new Error(
        `View definition [${kind ? `${kind}:` : ''}${id}] was not found or is ambiguous.`,
      );
    }

    return value;
  }

  all(kind = null) {
    return [
      ...this.entries.values(),
    ]
      .filter(
        (entry) => (
          !kind
          || entry.kind === kind
        ),
      )
      .sort(
        (left, right) => (
          `${left.kind}:${left.id}`
            .localeCompare(
              `${right.kind}:${right.id}`,
            )
        ),
      );
  }

  async discover(options = {}) {
    const files = [];

    for (
      const directory
      of options.paths || this.paths
    ) {
      files.push(
        ...await walkFiles(
          directory,
          {
            extensions:
              new Set([
                '.js',
                '.mjs',
              ]),

            maxFiles:
              this.maxDefinitions * 3,
          },
        ),
      );
    }

    const issues = [];

    for (const file of files) {
      try {
        const module =
          await importFresh(file);

        const definition =
          definitionFromModule(module);

        if (!definition) {
          continue;
        }

        this.register(definition);
      } catch (error) {
        issues.push({
          code:
            'VIEW_DEFINITION_LOAD_FAILED',

          severity:
            'error',

          file,

          message:
            error?.message
            || String(error),
        });
      }
    }

    this.discovered = true;

    return {
      files:
        files.length,

      definitions:
        this.entries.size,

      issues,
    };
  }

  snapshot() {
    return Object.freeze({
      revision:
        this.revision,

      definitions:
        this.all()
          .map(
            (entry) => ({
              kind:
                entry.kind,

              id:
                entry.id,

              version:
                entry.version,
            }),
          ),
    });
  }
}

export default ViewDefinitionRegistry;
