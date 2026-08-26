'use strict';

export class InspectCommand {
  constructor(colors) { this.colors = colors; }
  async handle(value = '', options = {}) {
    const input = options.hex === true
      ? Buffer.from(String(value).replace(/\s+/g, ''), 'hex').toString('utf8')
      : String(value ?? '');
    return {
      explanation: this.colors.explain(input),
      security: this.colors.runtime.security.report(input),
      visibleLength: this.colors.visibleLength(input),
      plain: this.colors.strip(input),
    };
  }
}

export default InspectCommand;
