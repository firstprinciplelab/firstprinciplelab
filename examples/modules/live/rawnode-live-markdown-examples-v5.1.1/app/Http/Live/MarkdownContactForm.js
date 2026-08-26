'use strict';

import { LiveComponent, action, form } from '#live';

const RULES = Object.freeze({
  name: 'required|string|min:2|max:80',
  email: 'required|email|max:160',
  message: 'required|string|min:10|max:2000',
});

function freshForm(values = {}) {
  return form({
    name: String(values.name || ''),
    email: String(values.email || ''),
    message: String(values.message || ''),
  })
    .rules(RULES)
    .submit('submit');
}

export default class MarkdownContactForm extends LiveComponent {
  static key = 'markdown-contact-form';

  static view = {
    name: 'live.markdown-contact-form',
    format: 'markdown',
    trust: 'application',
    options: {
      toc: false,
      components: true,
    },
  };

  static explicitActions = true;
  static actions = {
    submit: action(),
    reset: action(),
  };

  static syncAllow = [
    'contact.data.name',
    'contact.data.email',
    'contact.data.message',
  ];

  async mount(props = {}) {
    await super.mount({
      sent: false,
      contact: freshForm(props).toJSON(),
    });
  }

  submit() {
    const contact = freshForm(this.state.contact?.data || {});

    if (!contact.validate()) {
      this.state.sent = false;
      this.state.contact = contact.toJSON();
      return false;
    }

    this.state.contact = contact.toJSON();
    this.state.sent = true;

    this.emit('contact:sent', {
      name: contact.get('name'),
      email: contact.get('email'),
    });

    return true;
  }

  reset() {
    this.state.sent = false;
    this.state.contact = freshForm().toJSON();
    this.clearErrors();
    return true;
  }
}
