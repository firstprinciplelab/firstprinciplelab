'use strict';

export class ThemeValidateCommand {
  constructor(colors) { this.colors = colors; }
  async handle(name = null) {
    if (name) return this.colors.validateTheme(name);
    const results = this.colors.themesList().map((theme) => this.colors.validateTheme(theme.name));
    return { ok: results.every((result) => result.ok), results };
  }
}

export default ThemeValidateCommand;
