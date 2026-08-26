'use strict';

import ViewStudioManager
  from './ViewStudioManager.js';

import {
  createViewStudioCommands,
} from './console/ViewStudioCommands.js';

import {
  bindService,
  resolveService,
  tagService,
} from './support/index.js';

export * from './support/index.js';
export * from './contracts/index.js';
export * from './registry/index.js';
export * from './discovery/index.js';
export * from './analysis/index.js';
export * from './validation/index.js';
export * from './manifest/index.js';
export * from './generation/index.js';
export * from './runtime/index.js';
export * from './testing/index.js';
export * from './preview/index.js';
export * from './console/index.js';

export {
  ViewStudioManager,
};

function commandBinding(name) {
  return (
    'command.view-studio.'
    + String(name)
      .replace(/:+/g, '.')
      .replace(
        /[^A-Za-z0-9_.-]+/g,
        '.',
      )
  );
}

function existingCommand(
  app,
  name,
) {
  const registry =
    resolveService(
      app,
      'console.registry',
    )
    || resolveService(
      app,
      'command.registry',
    );

  try {
    if (registry?.has?.(name)) {
      return true;
    }
  } catch {}

  try {
    if (registry?.find?.(name)) {
      return true;
    }
  } catch {}

  return false;
}

function studioSettings(
  app,
  options,
) {
  if (
    options?.settings
    && typeof options.settings
      === 'object'
  ) {
    return options.settings;
  }

  const config =
    resolveService(
      app,
      'config',
    );

  try {
    const value =
      config?.get?.(
        'view-studio',
      )
      || config?.get?.(
        'viewStudio',
      );

    if (
      value
      && typeof value === 'object'
      && !Array.isArray(value)
    ) {
      return value;
    }
  } catch {}

  return {};
}

function commandIdentity(command) {
  return String(
    command?.name
    || command?.signature
    || '',
  )
    .trim()
    .split(/\s+/)[0]
    .toLowerCase();
}

function mergeCommands(
  current,
  additions,
) {
  const output = [];
  const seen = new Set();

  for (
    const command
    of [
      ...(Array.isArray(current)
        ? current
        : []),
      ...(Array.isArray(additions)
        ? additions
        : []),
    ]
  ) {
    const identity =
      commandIdentity(command);

    if (
      !identity
      || seen.has(identity)
    ) {
      continue;
    }

    seen.add(identity);
    output.push(command);
  }

  return Object.freeze(output);
}

function publishProviderCommands(
  provider,
  manager,
  commands,
) {
  if (!provider) {
    return commands;
  }

  const merged =
    mergeCommands(
      provider.commands,
      commands,
    );

  provider.viewStudio =
    manager;

  provider.commands =
    merged;

  if (
    typeof provider.getCommands
    !== 'function'
  ) {
    Object.defineProperty(
      provider,
      'getCommands',
      {
        configurable: true,
        enumerable: false,
        value() {
          return this.commands;
        },
      },
    );
  }

  return merged;
}

export function installViewStudio(
  app,
  options = {},
) {
  if (!app) {
    throw new TypeError(
      'installViewStudio() requires an application.',
    );
  }

  const existing =
    resolveService(
      app,
      'view.studio',
    )
    || resolveService(
      app,
      'view.studio.manager',
    );

  if (existing) {
    const commands =
      resolveService(
        app,
        'view.studio.commands',
      )
      || createViewStudioCommands(
        existing,
      );

    publishProviderCommands(
      options.provider,
      existing,
      commands,
    );

    return existing;
  }

  const view =
    options.view
    || resolveService(
      app,
      'view',
    )
    || resolveService(
      app,
      'view.manager',
    );

  const manager =
    new ViewStudioManager({
      app,
      view,
      settings:
        studioSettings(
          app,
          options,
        ),
    });

  bindService(
    app,
    'view.studio',
    manager,
  );

  bindService(
    app,
    'view.studio.manager',
    manager,
  );

  bindService(
    app,
    'view.studio.registry',
    manager.registry,
  );

  bindService(
    app,
    'view.studio.components',
    manager.components,
  );

  bindService(
    app,
    'view.studio.stories',
    manager.stories,
  );

  bindService(
    app,
    'view.studio.presets',
    manager.presets,
  );

  bindService(
    app,
    'view.studio.manifest',
    manager.manifest,
  );

  bindService(
    app,
    'view.studio.generator',
    manager.generator,
  );

  bindService(
    app,
    'view.studio.runtime',
    manager.runtimeRegistrar,
  );

  const commands =
    createViewStudioCommands(
      manager,
    );

  bindService(
    app,
    'view.studio.commands',
    commands,
  );

  for (const command of commands) {
    if (
      existingCommand(
        app,
        command.name,
      )
    ) {
      continue;
    }

    const binding =
      commandBinding(
        command.name,
      );

    bindService(
      app,
      binding,
      command,
    );

    if (
      !tagService(
        app,
        binding,
        'console.command',
      )
    ) {
      throw new Error(
        `Could not tag View Studio command [${command.name}].`,
      );
    }
  }

  try {
    app.consoleNamespace?.(
      'view',
      {
        label:
          'View Studio',
        description:
          'Views, layouts, components, helpers, directives, Markdown, Universal View, manifests, previews, and release gates.',
        order:
          80,
      },
    );
  } catch {}

  if (
    typeof app.viewStudio
    !== 'function'
  ) {
    Object.defineProperty(
      app,
      'viewStudio',
      {
        configurable: true,
        enumerable: false,
        value:
          () => (
            resolveService(
              app,
              'view.studio',
            )
          ),
      },
    );
  }

  if (
    typeof app.viewStudioManifest
    !== 'function'
  ) {
    Object.defineProperty(
      app,
      'viewStudioManifest',
      {
        configurable: true,
        enumerable: false,
        value:
          () => (
            resolveService(
              app,
              'view.studio.manifest',
            )
          ),
      },
    );
  }

  publishProviderCommands(
    options.provider,
    manager,
    commands,
  );

  return manager;
}

export function createViewStudio(
  options = {},
) {
  return new ViewStudioManager(
    options,
  );
}

export default {
  installViewStudio,
  createViewStudio,
  ViewStudioManager,
};
