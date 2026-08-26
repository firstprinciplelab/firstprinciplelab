'use strict';

import { LiveComponent, action, prop } from '#live';

export default class VersionSwitcher extends LiveComponent {
  static key = 'docs-version-switcher';
  static view = 'live.docs.version-switcher';
  static explicitActions = true;
  static props = {
    current: prop('string').required().maxBytes(32),
    versions: prop('array').required().maxDepth(2).maxBytes(2048),
    path: prop('string').required().maxBytes(1024),
  };
  static actions = {
    select: action().validate(([version]) => typeof version === 'string' && version.length <= 32),
  };

  async mount() {
    await super.mount({ selected: this.props.current, message: '' });
  }

  select(version) {
    const selected = String(version || '').trim();
    const versions = Array.isArray(this.props.versions) ? this.props.versions.map(String) : [];
    if (!versions.includes(selected)) {
      this.error('version', 'Unsupported documentation version.');
      return false;
    }
    this.clearErrors();
    this.state.selected = selected;
    const parts = String(this.props.path || '').split('/').filter(Boolean);
    if (parts[0] === 'docs') parts[1] = selected;
    const url = parts[0] === 'docs' ? `/${parts.join('/')}` : `/docs/${selected}`;
    this.emit('docs:version-selected', { version: selected, url });
    return true;
  }
}
