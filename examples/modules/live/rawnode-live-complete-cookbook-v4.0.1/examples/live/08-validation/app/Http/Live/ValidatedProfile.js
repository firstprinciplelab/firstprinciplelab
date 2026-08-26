'use strict';
import { LiveComponent, action } from '#live';
export default class ValidatedProfile extends LiveComponent {
  static key = 'validated-profile';
  static explicitActions = true;
  static actions = {
    save: action().validate(async (params, ctx) => {
      const input = params[0] || {};
      const validator = ctx.app?.resolve?.('validator') || ctx.app?.resolve?.('validator.manager');
      if (!validator) return typeof input.name === 'string' && /^\S+@\S+\.\S+$/.test(String(input.email || ''));
      try { await validator.validate(input, { name: 'required|string|max:80', email: 'required|email|max:160' }, { maxDepth: 8, maxErrors: 20 }); return true; }
      catch (error) { throw Object.assign(error, { code: error.code || 'LIVE_ACTION_VALIDATION_FAILED', status: 422 }); }
    }),
  };
  async mount() { await super.mount({ profile: { name: '', email: '' }, saved: false }); }
  save(profile) { this.state.profile = { name: String(profile.name), email: String(profile.email) }; this.state.saved = true; }
}
