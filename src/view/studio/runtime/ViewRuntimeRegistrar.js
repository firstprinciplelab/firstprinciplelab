'use strict';

import {
  callFirst,
  resolveInside,
} from '../support/index.js';


function registrationReceipt(
  result,
  view,
) {
  const type =
    result === null
      ? 'null'
      : Array.isArray(result)
        ? 'array'
        : typeof result;

  return Object.freeze({
    applied:
      result !== undefined,

    returnedSelf:
      result === view,

    resultType:
      type,

    resultClass:
      result
      && (
        typeof result === 'object'
        || typeof result === 'function'
      )
        ? result.constructor?.name
          || null
        : null,
  });
}

export class ViewRuntimeRegistrar {
  constructor(options = {}) {
    this.view =
      options.view || null;

    this.root =
      options.root
      || process.cwd();

    this.registered =
      new Set();
  }

  key(definition) {
    return (
      `${definition.kind}:`
      + `${definition.id}:`
      + `${definition.version}`
    );
  }

  async register(
    definition,
    context = {},
  ) {
    const key =
      this.key(definition);

    if (this.registered.has(key)) {
      return {
        ok: true,
        unchanged: true,
        key,
      };
    }

    if (!this.view) {
      return {
        ok: false,
        unavailable: true,
        key,
      };
    }

    const cls =
      definition.class;

    let result;

    if (
      definition.kind === 'helper'
      || definition.kind === 'filter'
    ) {
      const handler =
        cls.handle.bind(cls);

      result =
        await callFirst(
          [this.view],
          [
            'helper',
            'registerHelper',
          ],
          definition.name,
          handler,
          {
            pure:
              definition.pure,
            async:
              definition.async,
            studio:
              true,
          },
        );
    } else if (
      definition.kind === 'directive'
    ) {
      const compiler =
        cls.compile.bind(cls);

      result =
        await callFirst(
          [this.view],
          [
            'directive',
            'registerDirective',
          ],
          definition.name,
          compiler,
          {
            modes:
              definition.modes,
            studio:
              true,
          },
        );
    } else if (
      definition.kind === 'global'
    ) {
      const values =
        await cls.resolve({
          ...context,
          view:
            this.view,
        });

      result =
        await callFirst(
          [this.view],
          [
            'share',
            'globals',
          ],
          values,
        );
    } else if (
      definition.kind === 'composer'
    ) {
      const compose =
        cls.compose.bind(cls);

      result =
        await callFirst(
          [this.view],
          [
            'composer',
            'registerComposer',
          ],
          definition.views,
          compose,
        );
    } else if (
      definition.kind === 'creator'
    ) {
      const create =
        cls.create.bind(cls);

      result =
        await callFirst(
          [this.view],
          [
            'creator',
            'registerCreator',
          ],
          definition.views,
          create,
        );
    } else if (
      definition.kind === 'namespace'
    ) {
      result =
        await callFirst(
          [this.view],
          [
            'namespace',
            'addNamespace',
          ],
          definition.name,
          resolveInside(
            this.root,
            definition.root,
            'View namespace root',
          ),
        );
    } else if (
      definition.kind === 'theme'
    ) {
      result =
        await callFirst(
          [this.view],
          [
            'theme',
            'registerTheme',
          ],
          definition.name,
          {
            root:
              resolveInside(
                this.root,
                definition.root,
                'View theme root',
              ),
            extends:
              definition.extends,
            variables:
              definition.themeVariables,
          },
        );
    } else if (
      definition.kind === 'tenant'
    ) {
      result =
        await callFirst(
          [this.view],
          [
            'tenant',
            'registerTenant',
          ],
          definition.tenant,
          {
            root:
              resolveInside(
                this.root,
                definition.root,
                'View tenant root',
              ),
            theme:
              definition.theme,
          },
        );
    } else if (
      definition.kind
      === 'markdown-extension'
    ) {
      result =
        await callFirst(
          [this.view],
          [
            'markdownExtension',
            'registerMarkdownExtension',
          ],
          definition.name,
          cls.extension({
            ...context,
            view:
              this.view,
          }),
          {
            priority:
              definition.priority,
          },
        );
    } else if (
      definition.kind
      === 'markdown-transform'
    ) {
      result =
        await callFirst(
          [this.view],
          [
            'markdownTransform',
            'registerMarkdownTransform',
          ],
          definition.name,
          cls.transform.bind(cls),
          {
            priority:
              definition.priority,
          },
        );
    } else {
      return {
        ok: true,
        declarative: true,
        key,
      };
    }

    this.registered.add(key);

    return {
      ok: true,
      key,
      ...registrationReceipt(
        result,
        this.view,
      ),
    };
  }

  async registerAll(
    definitions,
    context = {},
  ) {
    const results = [];
    const issues = [];

    const ordered =
      [...definitions]
        .sort(
          (left, right) => {
            const priorities = {
              namespace: 10,
              theme: 20,
              tenant: 30,
              global: 40,
              helper: 50,
              filter: 55,
              directive: 60,
              composer: 70,
              creator: 80,
              'markdown-extension': 90,
              'markdown-transform': 100,
            };

            return (
              (priorities[left.kind] || 1_000)
              - (priorities[right.kind] || 1_000)
            );
          },
        );

    for (const definition of ordered) {
      try {
        results.push(
          await this.register(
            definition,
            context,
          ),
        );
      } catch (error) {
        issues.push({
          code:
            'VIEW_RUNTIME_REGISTRATION_FAILED',

          severity:
            'error',

          definition:
            definition.id,

          kind:
            definition.kind,

          message:
            error?.message
            || String(error),
        });
      }
    }

    return {
      ok:
        issues.length === 0,
      registered:
        this.registered.size,
      results,
      issues,
    };
  }

  clearState() {
    this.registered.clear();
  }
}

export default ViewRuntimeRegistrar;
