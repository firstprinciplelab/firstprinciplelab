'use strict';

function stringify(value) { return `${JSON.stringify(value, null, 2)}\n`; }
class BaseCssCommand {
  constructor(app, manager) { this.app = app; this._manager = manager; }
  get manager() { return typeof this._manager === 'function' ? this._manager() : this._manager; }
  output(value, options = {}) { if (options.return === true) return value; process.stdout.write(options.json === false ? `${formatText(value)}\n` : stringify(value)); return value; }
}
export class CssDoctorCommand extends BaseCssCommand {
  signature = 'css:doctor {--json}'; description = 'Inspect RawNode CSS configuration, registries, limits, and runtime health.';
  async handle(options = {}) { return this.output(this.manager.doctor(), options); }
}
export class CssManifestCommand extends BaseCssCommand {
  signature = 'css:manifest {--json}'; description = 'Print the current RawNode CSS manifest.';
  async handle(options = {}) { return this.output(this.manager.manifest(), options); }
}
export class CssTokensCommand extends BaseCssCommand {
  signature = 'css:tokens {--json}'; description = 'List RawNode CSS design tokens and generated variables.';
  async handle(options = {}) { return this.output(this.manager.tokens.snapshot(), options); }
}
export class CssThemesCommand extends BaseCssCommand {
  signature = 'css:themes {--json}'; description = 'List RawNode CSS themes and inheritance metadata.';
  async handle(options = {}) { return this.output(this.manager.themes.snapshot(), options); }
}
export class CssMetricsCommand extends BaseCssCommand {
  signature = 'css:metrics {--prometheus}'; description = 'Inspect RawNode CSS metrics.';
  async handle(options = {}) { const value = options.prometheus ? this.manager.metrics.prometheus() : this.manager.metrics.snapshot(); if (options.return === true) return value; process.stdout.write(typeof value === 'string' ? value : stringify(value)); return value; }
}
export function createCssCommands(app, manager) { return [CssDoctorCommand,CssManifestCommand,CssTokensCommand,CssThemesCommand,CssMetricsCommand].map((Command)=>new Command(app,manager)); }
function formatText(value) { return typeof value === 'string' ? value : JSON.stringify(value); }
export default createCssCommands;
