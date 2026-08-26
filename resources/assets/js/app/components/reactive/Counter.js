'use strict';

//import { ReactiveComponent } from '#reactive/component';

// import {
//   ReactiveComponent,
// } from '#reactive/component/client';

import {
  ReactiveComponent,
} from '/assets/js/reactive/component/client/index.js';

export default class Counter extends ReactiveComponent {
  static key = 'counter';

  static props = {
    count: { type: Number, default: 5 },
    title: { type: String, default: 'Reactive Counter' },
  };

  static actions = [
    'increment',
    'decrement',
    'reset',
    'incrementAsync',
  ];

  state(props = {}) {
    const count = Number(props.count ?? 5);
    return {
      count: Number.isFinite(count) ? count : 0,
      title: String(props.title || 'Reactive Counter'),
    };
  }

  computedState() {
    return {
      doubled: () => this.state.count * 2,
    };
  }

  increment() {
    this.state.count += 1;
  }

  decrement() {
    this.state.count -= 1;
  }

  reset() {
    this.state.count = 0;
  }

  async incrementAsync({ signal }) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 300);
      signal?.addEventListener?.('abort', () => {
        clearTimeout(timer);
        reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    });
    this.increment();
  }

  render() {
    const document = this.host.ownerDocument;
    const section = document.createElement('section');
    section.className = 'rn-reactive-counter card';
    section.tabIndex = 0;
    section.setAttribute('aria-label', 'Reactive counter');
    section.setAttribute('r-on:keydown.enter.prevent', 'increment');
    section.setAttribute('r-on:keydown.up.prevent', 'increment');
    section.setAttribute('r-on:keydown.down.prevent', 'decrement');
    section.setAttribute('r-on:keydown.esc.prevent', 'reset');

    const body = document.createElement('div');
    body.className = 'card-body d-grid gap-3';

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.setAttribute('data-ref', 'title');
    title.setAttribute('r-bind:text', 'title');

    const output = document.createElement('output');
    output.className = 'display-4 fw-bold';
    output.setAttribute('data-ref', 'count');
    output.setAttribute('r-bind:text', 'count');
    output.setAttribute('aria-live', 'polite');
    output.setAttribute('aria-atomic', 'true');

    const doubled = document.createElement('p');
    doubled.className = 'text-body-secondary mb-0';
    const doubledLabel = document.createTextNode('Doubled: ');
    const doubledValue = document.createElement('strong');
    doubledValue.setAttribute('r-bind:text', 'doubled');
    doubled.append(doubledLabel, doubledValue);

    const controls = document.createElement('div');
    controls.className = 'd-flex flex-wrap gap-2';
    controls.append(
      actionButton(document, 'decrement', '−', 'btn btn-outline-secondary'),
      actionButton(document, 'increment', '+', 'btn btn-primary'),
      actionButton(document, 'reset', 'Reset', 'btn btn-outline-danger'),
      actionButton(document, 'incrementAsync', 'Async +', 'btn btn-outline-primary'),
    );

    const pending = document.createElement('p');
    pending.className = 'text-info mb-0';
    pending.setAttribute('role', 'status');
    pending.setAttribute('r-show', 'pending');
    pending.textContent = 'Updating…';

    const error = document.createElement('p');
    error.className = 'text-danger mb-0';
    error.setAttribute('role', 'alert');
    error.setAttribute('r-show', 'errorMessage');
    error.setAttribute('r-bind:text', 'errorMessage');

    body.append(title, output, doubled, controls, pending, error);
    section.appendChild(body);
    return section;
  }
}

function actionButton(document, action, label, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.setAttribute('r-on:click', action);
  button.setAttribute('r-bind:disabled', 'pending');
  return button;
}
