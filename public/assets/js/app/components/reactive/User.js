'use strict';

import { ReactiveComponent } from '#reactive/component';

export default class User extends ReactiveComponent {
  static key = 'user';
  static props = {
    "title": {
      "type": String,
      "default": "User"
    }
  };
  static actions = [
  "refresh"
];

  state(props = {}) {
    return {
      title: String(props.title || 'User'),
    };
  }

  async refresh() {
    this.emit('user:refresh', { component: this });
  }

  render() {
    const document = this.host.ownerDocument;
    const section = document.createElement('section');
    section.className = 'rn-reactive-component';
    section.setAttribute('aria-labelledby', `user-title-${this.id}`);

    const title = document.createElement('h2');
    title.id = `user-title-${this.id}`;
    title.setAttribute('r-bind:text', 'title');

    const controls = document.createElement('div');
    controls.className = 'd-flex flex-wrap gap-2';
    controls.appendChild(actionButton(document, 'refresh', 'Refresh'));

    section.append(title, controls);
    return section;
  }
}

function actionButton(document, action, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-primary';
  button.textContent = label;
  button.setAttribute('r-on:click', action);
  button.setAttribute('r-bind:disabled', 'pending');
  return button;
}
