'use strict';

export function registerDefaultThemes(registry, colors) {
  registry.define('default', {
    error: colors.bold.red,
    warning: colors.bold.yellow,
    success: colors.bold.green,
    info: colors.cyan,
    debug: colors.magenta,
    muted: colors.dim.white,
    accent: colors.bold.blue,
    link: colors.underline.cyan,
    heading: colors.bold.white,
    code: colors.yellow,
  }, { active: true });

  registry.define('accessible', {
    extends: 'default',
    roles: {
      error: colors.bold.underline.red,
      warning: colors.bold.underline.yellow,
      success: colors.bold.underline.green,
      info: colors.bold.cyan,
    },
  }, { extends: 'default' });

  return registry;
}

export default registerDefaultThemes;
