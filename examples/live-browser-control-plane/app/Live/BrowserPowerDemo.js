'use strict';

import { LiveComponent, action } from '#live';

export default class BrowserPowerDemo extends LiveComponent {
  static key = 'browser-power-demo';
  static view = 'live.browser-power-demo';
  static explicitActions = true;
  static actions = {
    increment: action(),
    addItem: action(),
    removeItem: action(),
    saveProfile: action(),
    refresh: action(),
  };

  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:examples:browser-power-demo';
  static persistFields = ['count', 'items', 'profile'];

  async mount(props = {}) {
    await super.mount({
      count: Number(props.count || 0),
      items: Array.isArray(props.items) ? props.items : [
        { id: 'architecture', title: 'Ownership-aware DOM' },
        { id: 'reactivity', title: 'Local Reactive state' },
      ],
      profile: {
        name: String(props.name || 'RawNode Architect'),
        email: String(props.email || 'architect@rawnode.dev'),
      },
      revisionNote: 'Server truth remains authoritative.',
    });
  }

  increment(step = 1) {
    const value = Number(step);
    this.state.count += Number.isFinite(value) ? Math.max(-100, Math.min(100, value)) : 1;
    this.emit('browser:commands', {
      commands: [{ command: 'class.add', target: '[data-demo-count]', payload: { className: 'rn-pulse' } }],
    });
  }

  addItem(title = 'New streamed item') {
    const id = `item-${Date.now().toString(36)}`;
    this.state.items.push({ id, title: String(title).slice(0, 120) });
    this.emit('live:stream', {
      componentId: this.id,
      stream: 'capabilities',
      operations: [{ type: 'append', key: id, html: `<li data-rn-stream-key="${id}">${escapeHtml(title)}</li>` }],
    });
  }

  removeItem(id) {
    const key = String(id || '');
    this.state.items = this.state.items.filter((item) => item.id !== key);
    this.emit('live:stream', {
      componentId: this.id,
      stream: 'capabilities',
      operations: [{ type: 'remove', key }],
    });
  }

  saveProfile(profile = {}) {
    const name = String(profile?.name || '').trim();
    const email = String(profile?.email || '').trim();
    const errors = {};
    if (name.length < 2) errors.name = ['Name must contain at least two characters.'];
    if (!email.includes('@')) errors.email = ['Enter a valid email address.'];
    if (Object.keys(errors).length) {
      this.emit('form:errors', { form: 'profile', errors });
      return;
    }
    this.state.profile = { name: name.slice(0, 100), email: email.slice(0, 254) };
    this.emit('browser:commands', {
      commands: [{ command: 'event.dispatch', target: '[data-profile-form]', payload: { name: 'profile:saved', detail: { name } } }],
    });
  }

  refresh() {
    this.state.revisionNote = `Canonical refresh at ${new Date().toISOString()}`;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
