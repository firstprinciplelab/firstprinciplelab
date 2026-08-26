'use strict';
import { LiveComponent, action } from '#live';
import { EnforceLiveActionPolicy } from './Middleware/EnforceLiveActionPolicy.js';

export default class PolicyActions extends LiveComponent {
  static key = 'policy-actions';
  static explicitActions = true;
  static actions = {
    publicPing: action().public(),
    secretPing: action().private(),
    save: action()
      .auth()
      .can('live.component.update')
      .rateLimit({ max: 10, windowMs: 60_000 })
      .middleware(EnforceLiveActionPolicy)
      .validate((params) => typeof params[0] === 'string' && params[0].length <= 120),
    delegated: action().do(function delegatedHandler(value) { this.state.value = String(value); }),
  };
  async mount() { await super.mount({ value: '', saves: 0 }); }
  publicPing() { return 'pong'; }
  secretPing() { return 'not reachable'; }
  save(value) { this.state.value = value; this.state.saves += 1; }
}
