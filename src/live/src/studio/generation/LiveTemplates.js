'use strict';

import { camel, kebab, pascal } from '../support/index.js';

function actionEntries(type) {
  if (type === 'form') return ['submit: action()', 'reset: action()'];
  if (type === 'wizard') return ['next: action()', 'previous: action()', 'submit: action()'];
  if (type === 'collaboration') return ['applyOperation: action()', 'refresh: action()'];
  if (type === 'upload') return ['begin: action()', 'cancel: action()', 'complete: action()'];
  if (type === 'stream') return ['refresh: action()'];
  return ['increment: action()', 'decrement: action()', 'reset: action()'];
}

function methods(type) {
  if (type === 'form') return `
  async submit(payload = {}) {
    this.state.submittedAt = Date.now();
    this.state.payload = payload;
  }

  async reset() {
    this.state.payload = {};
    this.state.submittedAt = null;
  }`;
  if (type === 'wizard') return `
  async next() { this.state.step = Math.min(this.state.step + 1, this.state.totalSteps); }
  async previous() { this.state.step = Math.max(this.state.step - 1, 1); }
  async submit(payload = {}) { this.state.completed = true; this.state.payload = payload; }`;
  if (type === 'collaboration') return `
  async applyOperation(operation = {}) {
    this.state.operations = [...this.state.operations, { ...operation, receivedAt: Date.now() }].slice(-200);
    this.state.version++;
  }

  async refresh() { this.state.refreshedAt = Date.now(); }`;
  if (type === 'upload') return `
  async begin(upload = {}) { this.state.upload = { ...upload, status: 'running', progress: 0 }; }
  async cancel() { this.state.upload = { ...this.state.upload, status: 'cancelled' }; }
  async complete(result = {}) { this.state.upload = { ...this.state.upload, ...result, status: 'completed', progress: 100 }; }`;
  if (type === 'stream') return `
  async refresh() { this.state.items = [...this.state.items, { id: crypto.randomUUID(), at: Date.now() }].slice(-100); }`;
  return `
  async increment() { this.state.count++; }
  async decrement() { this.state.count--; }
  async reset() { this.state.count = 0; }`;
}

function initialState(type) {
  if (type === 'form') return `{ payload: {}, submittedAt: null }`;
  if (type === 'wizard') return `{ step: 1, totalSteps: 3, completed: false, payload: {} }`;
  if (type === 'collaboration') return `{ version: 0, operations: [], refreshedAt: null }`;
  if (type === 'upload') return `{ upload: { status: 'idle', progress: 0 } }`;
  if (type === 'stream') return `{ items: [] }`;
  return `{ count: 0 }`;
}

export function componentTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name);
  const type = options.type || 'component';
  const base = ['form', 'wizard'].includes(type) ? 'LiveForm' : 'LiveComponent';
  const imports = base === 'LiveForm' ? '{ LiveForm, action, prop }' : '{ LiveComponent, action, prop }';
  const state = options.state || (type === 'collaboration' ? 'clustered' : type === 'form' ? 'session' : 'ephemeral');
  const shouldPersist = ['session', 'persistent', 'clustered'].includes(state);
  return `'use strict';

import ${imports} from '#live';

export default class ${ClassName} extends ${base} {
  static key = '${key}';
  static liveType = '${type}';
  static view = 'live.${key}';
  static explicitActions = true;
  static statePolicy = '${state}';
  static shouldPersist = ${shouldPersist};
  static shouldBroadcast = ${options.broadcast === true || type === 'collaboration'};

  static actions = {
    ${actionEntries(type).join(',\n    ')},
  };

  static props = {
    title: prop('string').default('${ClassName}').maxBytes(256),
  };

  static roomPolicy = {
    membership: true,
    presence: ${options.presence === true || type === 'collaboration'},
  };

  async mount() {
    await super.mount(${initialState(type)});
  }
${methods(type)}
}
`;
}

export function viewTemplate(name, options = {}) {
  const key = kebab(name);
  const type = options.type || 'component';
  if (options.viewFormat === 'markdown') {
    return `---
title: "[[title]]"
component: "${key}"
---

# [[title]]

This Markdown view is rendered by **RawNode View** and owned by **RawNode Live**.
`;
  }
  if (type === 'form') return `<section class="rn-live rn-live-form" data-live-component="${key}">
  <h2>{{ title }}</h2>
  <form data-live-submit="submit">
    <label>
      Name
      <input type="text" name="name" data-live-model="payload.name" />
    </label>
    <button type="submit">Submit</button>
    <button type="button" data-live-action="reset">Reset</button>
  </form>
</section>
`;
  if (type === 'wizard') return `<section class="rn-live rn-live-wizard" data-live-component="${key}">
  <h2>{{ title }}</h2>
  <p>Step {{ step }} of {{ totalSteps }}</p>
  <button data-live-action="previous">Previous</button>
  <button data-live-action="next">Next</button>
  <button data-live-action="submit">Complete</button>
</section>
`;
  if (type === 'collaboration') return `<section class="rn-live rn-live-collaboration" data-live-component="${key}">
  <header><h2>{{ title }}</h2><span>Version {{ version }}</span></header>
  <div data-live-presence></div>
  <ol>{{#each operations}}<li>{{ this.id }}</li>{{/each}}</ol>
</section>
`;
  return `<section class="rn-live" data-live-component="${key}">
  <h2>{{ title }}</h2>
  <output>{{ count }}</output>
  <div class="rn-live-actions">
    <button data-live-action="decrement">−</button>
    <button data-live-action="increment">+</button>
    <button data-live-action="reset">Reset</button>
  </div>
</section>
`;
}

export function companionTemplate(name) {
  const ClassName = pascal(name);
  const key = kebab(name);
  return `'use strict';

import { signal, computed, effect } from '#reactive';

export function mount${ClassName}Companion({ root, live, signal: abortSignal } = {}) {
  if (!root) throw new TypeError('${ClassName} companion requires a root element.');
  const busy = signal(false);
  const status = computed(() => busy() ? 'Working…' : 'Ready');
  const stop = effect(() => root.dataset.companionStatus = status());
  const onPending = () => busy.set(true);
  const onSettled = () => busy.set(false);
  live?.on?.('${key}:pending', onPending);
  live?.on?.('${key}:settled', onSettled);
  const dispose = () => {
    stop?.();
    live?.off?.('${key}:pending', onPending);
    live?.off?.('${key}:settled', onSettled);
  };
  abortSignal?.addEventListener?.('abort', dispose, { once: true });
  return dispose;
}

export default mount${ClassName}Companion;
`;
}

export function storyTemplate(name, story = 'default', options = {}) {
  return `'use strict';

export default Object.freeze({
  name: '${kebab(story)}',
  component: '${kebab(name)}',
  props: { title: '${pascal(name)}' },
  state: ${initialState(options.type || 'component')},
  context: { user: { id: 'story-user' }, tenant: { id: 'story-tenant' } },
  steps: [],
});
`;
}

export function testTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ${ClassName} from '../../app/Live/${ClassName}.js';

test('${ClassName} declares a stable Live identity', () => {
  assert.equal(typeof ${ClassName}.key, 'string');
  assert.ok(${ClassName}.key.length > 0);
  assert.equal(${ClassName}.explicitActions, true);
});
`;
}

export function policyTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';

export default class ${ClassName}Policy {
  async join({ user, tenant }) { return Boolean(user?.id && tenant?.id); }
  async action({ user, action }) { return Boolean(user?.id && action); }
  async view({ user }) { return Boolean(user?.id); }
}
`;
}

export function middlewareTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';

export default class ${ClassName} {
  async handle(context, next) {
    if (!context?.user?.id) throw new Error('Authentication is required.');
    return next();
  }
}
`;
}

export function listenerTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';

export default class ${ClassName} {
  async handle(event, context = {}) {
    context.logger?.debug?.('[Live] ${ClassName}', { event: event?.name || null });
  }
}
`;
}

export function layoutTemplate(name, { mode = 'live', clientScript = '/assets/js/live.js', sdspaScript = '/assets/js/rawnode-sdspa.js' } = {}) {
  const key = kebab(name);
  const sdspa = mode === 'sdspa';
  return `<!doctype html>
<html lang="{{ locale || 'en' }}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="rn-live-layout" content="${key}" />
  <title>{{ title || '${pascal(name)}' }}</title>
  <link rel="stylesheet" href="/assets/css/live/layouts.css" />
  {{#if importmap}}<script type="importmap">{{ importmap }}</script>{{/if}}
</head>
<body>
  <div id="rn-layout" data-live-layout="${key}">
    <main id="app"${sdspa ? ' data-rn-spa-target' : ''}>{{{ content }}}</main>
  </div>
  <script type="module" src="${clientScript}"></script>
  ${sdspa ? `<script type="module" src="${sdspaScript}"></script>` : ''}
</body>
</html>
`;
}

export function pageViewTemplate(name) {
  return `<article class="rn-live-page" data-live-page="${kebab(name)}">
  <header><h1>{{ title }}</h1></header>
  <section data-live-page-content>{{{ content }}}</section>
</article>
`;
}
