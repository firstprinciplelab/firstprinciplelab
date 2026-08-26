'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvSimpleParent extends LiveComponent {
  static key = 'nested-rnv-simple-parent';
  static view = 'live.examples.nested-rnv.simple-parent';
  static explicitActions = true;

  static actions = {
    changeMessage: action(),
    changeAccent: action(),
  };

  static props = {
    title: prop('string')
      .default('Basic nested .rnv components')
      .maxBytes(256),
  };

  async mount() {
    await super.mount({
      messageIndex: 0,
      accentIndex: 0,
      message: 'Hello from the parent',
      accent: 'indigo',
      parentRenders: 0,
    });
  }

  changeMessage() {
    const messages = [
      'Hello from the parent',
      'Typed props changed',
      'The child identity stayed stable',
    ];

    this.state.messageIndex = (
      normalizeIndex(this.state.messageIndex) + 1
    ) % messages.length;

    this.state.message = messages[this.state.messageIndex];
    this.state.parentRenders++;
  }

  changeAccent() {
    const accents = ['indigo', 'emerald', 'amber'];

    this.state.accentIndex = (
      normalizeIndex(this.state.accentIndex) + 1
    ) % accents.length;

    this.state.accent = accents[this.state.accentIndex];
    this.state.parentRenders++;
  }
}

function normalizeIndex(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0
    ? number
    : 0;
}
