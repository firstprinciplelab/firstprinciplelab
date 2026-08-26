'use strict';

// resources/assets/js/app/components/web/Post.js
import { defineWebComponent } from '#component';
import Component from '../reactive/Post.js';

export const tagName = 'rn-post';

if (!customElements.get(tagName)) {
  defineWebComponent(tagName, Component, { shadow: { mode: 'open' } });
}

export default customElements.get(tagName);
