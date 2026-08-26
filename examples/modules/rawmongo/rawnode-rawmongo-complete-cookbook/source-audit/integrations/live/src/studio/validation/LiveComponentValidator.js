'use strict';
import { LiveComponentCompiler } from '../compiler/LiveComponentCompiler.js';
import { LiveLintReport } from './LiveLintReport.js';

export class LiveComponentValidator {
  constructor(options = {}) { this.compiler = new LiveComponentCompiler(options); }
  async validate(definition, { registry = null, strict = false } = {}) {
    const compiled = await this.compiler.compile(definition, { registry });
    const report = new LiveLintReport({ target: definition.id });
    for (const error of compiled.errors) report.error(error.code || 'validation_error', error.message || error.code, error);
    for (const warning of compiled.warnings) strict ? report.error(warning.code || 'strict_warning', warning.message || warning.code, warning) : report.warn(warning.code || 'warning', warning.message || warning.code, warning);
    return { definition, compiled, report: report.toJSON() };
  }
}
export default LiveComponentValidator;
