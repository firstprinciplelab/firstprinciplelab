'use strict';

// resources/assets/js/app/components/reactive/PostCard.js
import { ReactiveComponent } from '#reactive/component/client';

export default class PostCard extends ReactiveComponent {
  static key = 'post-card';
  static props = Object.freeze({ title: { type: String, default: 'PostCard' } });
  static actions = Object.freeze(['increment', 'reset']);

  state() { return { count: 0 }; }
  computedState() { return { doubled: () => this.state.count * 2 }; }
  increment() { this.state.count += 1; }
  reset() { this.state.count = 0; }

  render() {
    const documentRef = this.host.ownerDocument;
    const section = documentRef.createElement('section');
    const heading = documentRef.createElement('h2');
    heading.setAttribute('r-bind:text', 'title');
    const output = documentRef.createElement('output');
    output.setAttribute('r-bind:text', 'count');
    output.setAttribute('aria-live', 'polite');
    const button = documentRef.createElement('button');
    button.type = 'button'; button.textContent = 'Increment'; button.setAttribute('r-on:click', 'increment');
    section.append(heading, output, button);
    return section;
  }
}
