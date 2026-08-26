'use strict';

export class CapabilitiesCommand {
  constructor(colors) { this.colors = colors; }
  async handle() {
    return {
      ...this.colors.capabilities(),
      profile: this.colors.profile,
      environment: {
        term: process.env.TERM || null,
        colorTerm: process.env.COLORTERM || null,
        termProgram: process.env.TERM_PROGRAM || null,
        ci: process.env.CI || null,
        noColor: process.env.NO_COLOR !== undefined,
        forceColor: process.env.FORCE_COLOR ?? null,
      },
    };
  }
}

export default CapabilitiesCommand;
