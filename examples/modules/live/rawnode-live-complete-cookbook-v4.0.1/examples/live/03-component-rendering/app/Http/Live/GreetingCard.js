'use strict';
import { LiveComponent } from '#live';
export default class GreetingCard extends LiveComponent {
  static key = 'greeting-card';
  static view = 'live.greeting-card';
  static explicitActions = true;
  static actions = [];
  async mount(props = {}) { await super.mount({ name: String(props.name || 'RawNode') }); }
}
