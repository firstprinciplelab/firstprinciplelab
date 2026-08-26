'use strict';

import { LiveComponent, action, prop } from '#live';

export default class CodePlayground extends LiveComponent {
  static key = 'docs-code-playground';
  static view = 'live.docs.code-playground';
  static explicitActions = true;
  static props = {
    example: prop('string').default('{"framework":"RawNode","zeroDependencies":true}').maxBytes(2048),
  };
  static actions = { formatJson: action(), reset: action() };
  static syncAllow = ['source'];
  static syncMaxFields = 1;
  static syncMaxDepth = 1;
  static syncMaxValueBytes = 4096;

  async mount() { await super.mount({ source: this.props.example, output: '', valid: null }); }

  formatJson() {
    try {
      const value = JSON.parse(String(this.state.source || ''));
      this.state.output = JSON.stringify(value, null, 2).slice(0, 8192);
      this.state.valid = true;
      this.clearErrors();
      return true;
    } catch {
      this.state.output = '';
      this.state.valid = false;
      this.error('source', 'Enter valid JSON. This playground never evaluates JavaScript.');
      return false;
    }
  }

  reset() { this.state.source = this.props.example; this.state.output = ''; this.state.valid = null; this.clearErrors(); }
}
