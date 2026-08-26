'use strict';

import { CommandUnavailableError } from '../errors/ConsoleError.js';

export class EnforceRequiredServices {
  async handle(context, next) {
    const required = context.descriptor?.meta?.requires || [];
    const missing = [];
    for (const key of required) {
      let available = false;
      for (const target of [context.app, context.container]) {
        try {
          if (target?.has?.(key) || target?.bound?.(key)) { available = true; break; }
        } catch {}
      }
      if (!available) missing.push(key);
    }
    if (missing.length) throw new CommandUnavailableError(context.command, { missingServices: missing });
    return next();
  }
}

export default EnforceRequiredServices;
