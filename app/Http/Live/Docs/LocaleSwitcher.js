'use strict';

import { LiveComponent, action, prop } from '#live';

export default class LocaleSwitcher extends LiveComponent {
  static key = 'docs-locale-switcher';
  static view = 'live.docs.locale-switcher';
  static explicitActions = true;
  static props = {
    current: prop('string').required().maxBytes(16),
    locales: prop('array').required().maxDepth(2).maxBytes(2048),
  };
  static actions = {
    select: action().validate(([locale]) => typeof locale === 'string' && locale.length <= 16),
  };

  async mount() { await super.mount({ selected: this.props.current }); }

  select(locale) {
    const selected = String(locale || '').trim();
    const locales = Array.isArray(this.props.locales) ? this.props.locales.map(String) : [];
    if (!locales.includes(selected)) {
      this.error('locale', 'Unsupported documentation locale.');
      return false;
    }
    this.clearErrors();
    this.state.selected = selected;
    this.emit('docs:locale-selected', { locale: selected });
    return true;
  }
}
