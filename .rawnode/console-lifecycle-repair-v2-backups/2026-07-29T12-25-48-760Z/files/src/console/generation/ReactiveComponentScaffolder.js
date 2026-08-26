'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  atomicWriteFile,
  ensureDir,
} from '../utils/GeneratorUtils.js';

const SAFE_SEGMENT = /^[A-Za-z][A-Za-z0-9_-]*$/;
const SAFE_ACTION = /^[A-Za-z_$][A-Za-z0-9_$]{0,127}$/;
const TEMPLATES = new Set(['blank', 'counter', 'list', 'form', 'chat']);
const BLOCKED_NAMES = new Set(['__proto__', 'prototype', 'constructor']);

export class ReactiveComponentScaffolder {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
  }

  async scaffold(input = {}) {
    const identity = normalizeIdentity(input.name);
    const mode = input.paired === true ? 'paired' : 'client';
    const template = normalizeTemplate(input.template);
    const force = input.force === true;
    const dryRun = input.dryRun === true;
    const normalized = {
      ...input,
      mode,
      template,
      props: normalizeProps(input.props),
      actions: normalizeActions(input.actions),
    };
    const files = this._files(identity, normalized);
    const plan = [];

    for (const file of files) {
      const absolute = safeJoin(this.root, file.path);
      const exists = await pathExists(absolute);
      if (exists && !force) {
        throw Object.assign(new Error(`Refusing to overwrite ${file.path}. Use --force explicitly.`), {
          code: 'REACTIVE_SCAFFOLD_EXISTS',
          path: file.path,
        });
      }
      plan.push(Object.freeze({
        ...file,
        absolute,
        exists,
        action: exists ? 'replace' : 'create',
      }));
    }

    if (input.autoRegister === true) {
      plan.push(await this._registrationPlan(identity, normalized));
    }

    if (input.route === true) {
      plan.push(await this._routePlan(identity, {
        path: input.path,
        paired: mode === 'paired',
      }));
    }

    if (!dryRun) {
      for (const item of plan) {
        await ensureDir(item.absolute);
        await atomicWriteFile(item.absolute, item.content, {
          encoding: 'utf8',
          root: this.root,
          overwrite: item.kind === 'patch' || !item.exists || force,
        });
      }
    }

    return Object.freeze({
      mode,
      template,
      identity,
      dryRun,
      files: plan.map(({ content, ...item }) => Object.freeze(item)),
    });
  }

  _files(identity, options) {
    const clientPath = options.mode === 'paired'
      ? path.posix.join(
          'resources/assets/js/live/components',
          ...identity.classSegments.slice(0, -1),
          `${identity.className}Client.js`,
        )
      : path.posix.join(
          'resources/assets/js/app/components/reactive',
          ...identity.classSegments.slice(0, -1),
          `${identity.className}.js`,
        );

    if (options.mode === 'client') {
      return [
        {
          kind: 'client-component',
          path: clientPath,
          content: renderClientTemplate(identity, options.template, options),
        },
        {
          kind: 'view',
          path: `${path.posix.join('resources/views/reactive', ...identity.kebabSegments)}.rnv`,
          content: renderClientView(identity, options),
        },
      ];
    }

    return [
      {
        kind: 'server-live-component',
        path: path.posix.join(
          'app/Http/Live',
          ...identity.classSegments.slice(0, -1),
          `${identity.className}.js`,
        ),
        content: renderServerTemplate(identity, options.template, options),
      },
      {
        kind: 'server-live-view',
        path: `${path.posix.join('resources/views/live', ...identity.kebabSegments)}.rnv`,
        content: renderPairedLiveView(identity, options.template, options),
      },
      {
        kind: 'client-companion',
        path: clientPath,
        content: renderPairedClientTemplate(identity, options.template, options),
      },
      {
        kind: 'page-view',
        path: `${path.posix.join('resources/views/reactive', ...identity.kebabSegments)}.rnv`,
        content: renderPairedPageView(identity, options),
      },
    ];
  }

  async _registrationPlan(identity, options) {
    const filePath = 'resources/assets/js/app/components/reactive/index.js';
    const absolute = safeJoin(this.root, filePath);
    const exists = await pathExists(absolute);
    const current = exists
      ? await fs.readFile(absolute, 'utf8')
      : [
          "'use strict';",
          '',
          "import { reactiveComponents } from '#reactive/component';",
          '',
        ].join('\n');

    const paired = options.mode === 'paired';
    const className = paired ? `${identity.className}Client` : identity.className;
    const importPath = paired
      ? `../../../live/components/${identity.classSegments.slice(0, -1).concat(`${identity.className}Client`).join('/')}.js`
      : `./${identity.classSegments.join('/')}.js`;
    const importLine = `import ${className} from '${importPath}';`;
    const registerLine = `reactiveComponents.register(${className});`;
    let content = current.trimEnd();
    if (!content.includes(importLine)) content += `\n${importLine}`;
    if (!content.includes(registerLine)) content += `\n${registerLine}`;
    content += '\n';

    return {
      kind: 'patch',
      path: filePath,
      absolute,
      exists,
      action: exists ? 'patch' : 'create',
      content,
    };
  }

  async _routePlan(identity, options) {
    const filePath = 'routes/web.js';
    const absolute = safeJoin(this.root, filePath);
    const exists = await pathExists(absolute);
    const current = exists
      ? await fs.readFile(absolute, 'utf8')
      : "'use strict';\n\nimport { Router } from '#Router';\n";
    const routePath = normalizeRoutePath(
      options.path || `/reactive/${identity.kebabSegments.join('/')}`,
    );
    const viewName = `reactive.${identity.kebabSegments.join('.')}`;
    const marker = `// RawNode reactive component route: ${identity.key}`;
    let content = current.trimEnd();
    if (!content.includes(marker)) {
      content += `\n\n${marker}\nRouter.get('${routePath}', async (_req, res) => res.render('${viewName}'));\n`;
    }
    return {
      kind: 'patch',
      path: filePath,
      absolute,
      exists,
      action: exists ? 'patch' : 'create',
      content,
    };
  }
}

export async function scaffoldReactiveComponent(options = {}) {
  return await new ReactiveComponentScaffolder({ root: options.root }).scaffold(options);
}

export function normalizeIdentity(name) {
  const rawSource = String(name || '').trim().replace(/\\/g, '/');
  if (
    !rawSource
    || rawSource.startsWith('/')
    || rawSource.includes('..')
    || /[\0-\x1F\x7F]/.test(rawSource)
    || rawSource.includes('//')
  ) {
    throw Object.assign(new Error(`Unsafe or invalid reactive component name: ${rawSource || '[empty]'}`), {
      code: 'REACTIVE_SCAFFOLD_NAME_INVALID',
    });
  }

  const source = rawSource.replace(/\./g, '/');
  const rawSegments = source.split('/').map((segment) => segment.trim()).filter(Boolean);
  if (
    !rawSegments.length
    || rawSegments.length > 32
    || rawSegments.some((segment) => !SAFE_SEGMENT.test(segment) || BLOCKED_NAMES.has(segment))
  ) {
    throw Object.assign(new Error(`Unsafe or invalid reactive component name: ${source || '[empty]'}`), {
      code: 'REACTIVE_SCAFFOLD_NAME_INVALID',
    });
  }

  const classSegments = rawSegments.map(toPascal);
  const kebabSegments = rawSegments.map(toKebab);
  return Object.freeze({
    source,
    classSegments,
    kebabSegments,
    className: classSegments.at(-1),
    key: kebabSegments.join('.'),
    view: kebabSegments.join('.'),
  });
}

function renderClientTemplate(identity, template, options) {
  if (template === 'counter') return counterClient(identity, options);
  if (template === 'list') return listClient(identity, options);
  if (template === 'form') return formClient(identity, options);
  if (template === 'chat') return chatClient(identity, options);
  return blankClient(identity, options);
}

function blankClient(identity, options) {
  const actions = options.actions.length ? options.actions : ['refresh'];
  const props = propsSchema(options.props, { title: identity.className });
  const methods = actions.map((name) => `  async ${name}() {\n    this.emit('${identity.key}:${name}', { component: this });\n  }`).join('\n\n');

  return `'use strict';\n\nimport { ReactiveComponent } from '#reactive/component';\n\nexport default class ${identity.className} extends ReactiveComponent {\n  static key = '${identity.key}';\n  static props = ${indentJson(props, 2)};\n  static actions = ${JSON.stringify(actions, null, 2)};\n\n  state(props = {}) {\n    return {\n      title: String(props.title || '${identity.className}'),\n    };\n  }\n\n${methods}\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('section');\n    section.className = 'rn-reactive-component';\n    section.setAttribute('aria-labelledby', \`${identity.key}-title-\${this.id}\`);\n\n    const title = document.createElement('h2');\n    title.id = \`${identity.key}-title-\${this.id}\`;\n    title.setAttribute('r-bind:text', 'title');\n\n    const controls = document.createElement('div');\n    controls.className = 'd-flex flex-wrap gap-2';\n${actions.map((name) => `    controls.appendChild(actionButton(document, '${name}', '${humanize(name)}'));`).join('\n')}\n\n    section.append(title, controls);\n    return section;\n  }\n}\n\nfunction actionButton(document, action, label) {\n  const button = document.createElement('button');\n  button.type = 'button';\n  button.className = 'btn btn-primary';\n  button.textContent = label;\n  button.setAttribute('r-on:click', action);\n  button.setAttribute('r-bind:disabled', 'pending');\n  return button;\n}\n`;
}

function counterClient(identity, options) {
  const props = propsSchema(options.props, {
    count: 5,
    title: identity.className,
  });
  const actions = unique([
    'increment',
    'decrement',
    'reset',
    'incrementAsync',
    ...options.actions,
  ]);

  return `'use strict';\n\nimport { ReactiveComponent } from '#reactive/component';\n\nexport default class ${identity.className} extends ReactiveComponent {\n  static key = '${identity.key}';\n\n  static props = ${indentJson(props, 2)};\n\n  static actions = ${JSON.stringify(actions, null, 2)};\n\n  state(props = {}) {\n    const count = Number(props.count ?? 5);\n    return {\n      count: Number.isFinite(count) ? count : 0,\n      title: String(props.title || '${identity.className}'),\n    };\n  }\n\n  computedState() {\n    return {\n      doubled: () => this.state.count * 2,\n    };\n  }\n\n  increment() {\n    this.state.count += 1;\n  }\n\n  decrement() {\n    this.state.count -= 1;\n  }\n\n  reset() {\n    this.state.count = 0;\n  }\n\n  async incrementAsync({ signal }) {\n    await abortableDelay(300, signal);\n    this.increment();\n  }\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('section');\n    section.className = 'rn-reactive-counter card';\n    section.tabIndex = 0;\n    section.setAttribute('aria-label', '${identity.className}');\n    section.setAttribute('r-on:keydown.enter.prevent', 'increment');\n    section.setAttribute('r-on:keydown.up.prevent', 'increment');\n    section.setAttribute('r-on:keydown.down.prevent', 'decrement');\n    section.setAttribute('r-on:keydown.esc.prevent', 'reset');\n\n    const body = document.createElement('div');\n    body.className = 'card-body d-grid gap-3';\n\n    const title = document.createElement('h2');\n    title.className = 'h4';\n    title.setAttribute('r-bind:text', 'title');\n\n    const output = document.createElement('output');\n    output.className = 'display-4 fw-bold';\n    output.setAttribute('data-ref', 'count');\n    output.setAttribute('r-bind:text', 'count');\n    output.setAttribute('aria-live', 'polite');\n    output.setAttribute('aria-atomic', 'true');\n\n    const doubled = document.createElement('p');\n    doubled.className = 'text-body-secondary mb-0';\n    doubled.append(document.createTextNode('Doubled: '));\n    const doubledValue = document.createElement('strong');\n    doubledValue.setAttribute('r-bind:text', 'doubled');\n    doubled.appendChild(doubledValue);\n\n    const controls = document.createElement('div');\n    controls.className = 'd-flex flex-wrap gap-2';\n    controls.append(\n      actionButton(document, 'decrement', '−', 'btn btn-outline-secondary'),\n      actionButton(document, 'increment', '+', 'btn btn-primary'),\n      actionButton(document, 'reset', 'Reset', 'btn btn-outline-danger'),\n      actionButton(document, 'incrementAsync', 'Async +', 'btn btn-outline-primary'),\n    );\n\n    const pending = document.createElement('p');\n    pending.className = 'text-info mb-0';\n    pending.setAttribute('role', 'status');\n    pending.setAttribute('r-show', 'pending');\n    pending.textContent = 'Updating…';\n\n    const error = document.createElement('p');\n    error.className = 'text-danger mb-0';\n    error.setAttribute('role', 'alert');\n    error.setAttribute('r-show', 'errorMessage');\n    error.setAttribute('r-bind:text', 'errorMessage');\n\n    body.append(title, output, doubled, controls, pending, error);\n    section.appendChild(body);\n    return section;\n  }\n}\n\nfunction actionButton(document, action, label, className) {\n  const button = document.createElement('button');\n  button.type = 'button';\n  button.className = className;\n  button.textContent = label;\n  button.setAttribute('r-on:click', action);\n  button.setAttribute('r-bind:disabled', 'pending');\n  return button;\n}\n\nfunction abortableDelay(delay, signal) {\n  return new Promise((resolve, reject) => {\n    const timer = setTimeout(finish, delay);\n    const onAbort = () => finish(signal.reason || new DOMException('Aborted', 'AbortError'), true);\n    function finish(value, failed = false) {\n      clearTimeout(timer);\n      signal?.removeEventListener?.('abort', onAbort);\n      if (failed) reject(value);\n      else resolve(value);\n    }\n    if (signal?.aborted) onAbort();\n    else signal?.addEventListener?.('abort', onAbort, { once: true });\n  });\n}\n`;
}

function listClient(identity, options) {
  const props = propsSchema(options.props, {
    title: `${identity.className} List`,
    items: [],
  });
  return `'use strict';\n\nimport { ReactiveComponent } from '#reactive/component';\n\nexport default class ${identity.className} extends ReactiveComponent {\n  static key = '${identity.key}';\n  static props = ${indentJson(props, 2)};\n  static actions = ['add', 'remove', 'clear'];\n\n  state(props = {}) {\n    return {\n      title: String(props.title || '${identity.className} List'),\n      draft: '',\n      items: Array.isArray(props.items) ? props.items.map(normalizeItem) : [],\n    };\n  }\n\n  computedState() {\n    return {\n      itemCount: () => this.state.items.length,\n      isEmpty: () => this.state.items.length === 0,\n      cannotAdd: () => this.state.draft.trim().length === 0,\n    };\n  }\n\n  add() {\n    const label = this.state.draft.trim();\n    if (!label) return;\n    this.state.items = [...this.state.items, { id: createId(), label }];\n    this.state.draft = '';\n    return this.requestUpdate({ preserveDirty: true });\n  }\n\n  remove(id) {\n    this.state.items = this.state.items.filter((item) => item.id !== id);\n    return this.requestUpdate({ preserveDirty: true });\n  }\n\n  clear() {\n    this.state.items = [];\n    return this.requestUpdate({ preserveDirty: true });\n  }\n\n  mounted() {\n    this.listen(this.host, 'click', (event) => {\n      const button = event.target?.closest?.('[data-rn-remove-item]');\n      if (!button || !this.host.contains(button)) return;\n      void this.dispatch('remove', [button.getAttribute('data-rn-remove-item')], {\n        swallowErrors: true,\n      });\n    });\n  }\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('section');\n    section.className = 'card';\n\n    const body = document.createElement('div');\n    body.className = 'card-body d-grid gap-3';\n\n    const title = document.createElement('h2');\n    title.className = 'h4';\n    title.setAttribute('r-bind:text', 'title');\n\n    const form = document.createElement('form');\n    form.className = 'd-flex gap-2';\n    form.setAttribute('r-on:submit.prevent', 'add');\n    const input = document.createElement('input');\n    input.className = 'form-control';\n    input.placeholder = 'New item';\n    input.setAttribute('aria-label', 'New list item');\n    input.setAttribute('r-model.trim', 'draft');\n    const add = button(document, 'add', 'Add', 'btn btn-primary');\n    add.type = 'submit';\n    add.setAttribute('r-bind:disabled', 'cannotAdd');\n    form.append(input, add);\n\n    const summary = document.createElement('p');\n    summary.className = 'text-body-secondary mb-0';\n    summary.append(document.createTextNode('Items: '));\n    const count = document.createElement('strong');\n    count.setAttribute('r-bind:text', 'itemCount');\n    summary.appendChild(count);\n\n    const list = document.createElement('ul');\n    list.className = 'list-group';\n    for (const item of this.state.items) {\n      const row = document.createElement('li');\n      row.className = 'list-group-item d-flex align-items-center justify-content-between';\n      row.setAttribute('data-key', item.id);\n      const label = document.createElement('span');\n      label.textContent = item.label;\n      const remove = button(document, '', 'Remove', 'btn btn-sm btn-outline-danger');\n      remove.setAttribute('data-rn-remove-item', item.id);\n      row.append(label, remove);\n      list.appendChild(row);\n    }\n\n    const empty = document.createElement('p');\n    empty.className = 'text-body-secondary';\n    empty.setAttribute('r-show', 'isEmpty');\n    empty.textContent = 'No items yet.';\n\n    const clear = button(document, 'clear', 'Clear all', 'btn btn-outline-danger');\n    clear.setAttribute('r-bind:disabled', 'isEmpty');\n\n    body.append(title, form, summary, list, empty, clear);\n    section.appendChild(body);\n    return section;\n  }\n}\n\nfunction normalizeItem(item, index) {\n  if (item && typeof item === 'object') {\n    return { id: String(item.id || createId()), label: String(item.label || item.title || '') };\n  }\n  return { id: \`initial-\${index}-\${createId()}\`, label: String(item ?? '') };\n}\n\nfunction createId() {\n  return globalThis.crypto?.randomUUID?.() || \`item-\${Date.now()}-\${Math.random().toString(36).slice(2)}\`;\n}\n\nfunction button(document, action, label, className) {\n  const element = document.createElement('button');\n  element.type = 'button';\n  element.className = className;\n  element.textContent = label;\n  if (action) element.setAttribute('r-on:click', action);\n  return element;\n}\n`;
}

function formClient(identity, options) {
  const props = propsSchema(options.props, {
    title: `${identity.className} Form`,
    name: '',
    email: '',
  });
  return `'use strict';\n\nimport { ReactiveComponent } from '#reactive/component';\n\nexport default class ${identity.className} extends ReactiveComponent {\n  static key = '${identity.key}';\n  static props = ${indentJson(props, 2)};\n  static actions = ['submit', 'reset'];\n\n  state(props = {}) {\n    return {\n      title: String(props.title || '${identity.className} Form'),\n      name: String(props.name || ''),\n      email: String(props.email || ''),\n      validationError: '',\n      successMessage: '',\n    };\n  }\n\n  async submit({ signal }) {\n    this.state.validationError = '';\n    this.state.successMessage = '';\n    if (!this.state.name.trim() || !/^\\S+@\\S+\\.\\S+$/.test(this.state.email)) {\n      this.state.validationError = 'Enter a name and a valid email address.';\n      return;\n    }\n    await abortableDelay(350, signal);\n    this.state.successMessage = 'Form submitted locally.';\n    this.emit('${identity.key}:submitted', {\n      name: this.state.name,\n      email: this.state.email,\n    });\n  }\n\n  reset() {\n    this.transaction(() => {\n      this.state.name = '';\n      this.state.email = '';\n      this.state.validationError = '';\n      this.state.successMessage = '';\n    });\n  }\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('section');\n    section.className = 'card';\n    const body = document.createElement('form');\n    body.className = 'card-body d-grid gap-3';\n    body.setAttribute('r-on:submit.prevent', 'submit');\n\n    const title = document.createElement('h2');\n    title.className = 'h4';\n    title.setAttribute('r-bind:text', 'title');\n\n    const name = field(document, 'name', 'Name', 'text');\n    const email = field(document, 'email', 'Email', 'email');\n\n    const controls = document.createElement('div');\n    controls.className = 'd-flex gap-2';\n    const submit = document.createElement('button');\n    submit.type = 'submit';\n    submit.className = 'btn btn-primary';\n    submit.textContent = 'Submit';\n    submit.setAttribute('r-bind:disabled', 'pending');\n    const reset = document.createElement('button');\n    reset.type = 'button';\n    reset.className = 'btn btn-outline-secondary';\n    reset.textContent = 'Reset';\n    reset.setAttribute('r-on:click', 'reset');\n    reset.setAttribute('r-bind:disabled', 'pending');\n    controls.append(submit, reset);\n\n    const pending = status(document, 'pending', 'Submitting…', 'text-info');\n    const validation = status(document, 'validationError', '', 'text-danger');\n    validation.setAttribute('role', 'alert');\n    validation.setAttribute('r-bind:text', 'validationError');\n    const success = status(document, 'successMessage', '', 'text-success');\n    success.setAttribute('role', 'status');\n    success.setAttribute('r-bind:text', 'successMessage');\n    const actionError = status(document, 'errorMessage', '', 'text-danger');\n    actionError.setAttribute('role', 'alert');\n    actionError.setAttribute('r-bind:text', 'errorMessage');\n\n    body.append(title, name, email, controls, pending, validation, success, actionError);\n    section.appendChild(body);\n    return section;\n  }\n}\n\nfunction field(document, name, labelText, type) {\n  const group = document.createElement('label');\n  group.className = 'form-label';\n  group.append(document.createTextNode(labelText));\n  const input = document.createElement('input');\n  input.type = type;\n  input.name = name;\n  input.className = 'form-control mt-1';\n  input.setAttribute('r-model.trim', name);\n  input.setAttribute('r-bind:disabled', 'pending');\n  group.appendChild(input);\n  return group;\n}\n\nfunction status(document, binding, text, className) {\n  const element = document.createElement('p');\n  element.className = \`\${className} mb-0\`;\n  element.setAttribute('r-show', binding);\n  element.textContent = text;\n  return element;\n}\n\nfunction abortableDelay(delay, signal) {\n  return new Promise((resolve, reject) => {\n    const timer = setTimeout(finish, delay);\n    const onAbort = () => finish(signal.reason || new DOMException('Aborted', 'AbortError'), true);\n    function finish(value, failed = false) {\n      clearTimeout(timer);\n      signal?.removeEventListener?.('abort', onAbort);\n      if (failed) reject(value);\n      else resolve(value);\n    }\n    if (signal?.aborted) onAbort();\n    else signal?.addEventListener?.('abort', onAbort, { once: true });\n  });\n}\n`;
}

function chatClient(identity, options) {
  const props = propsSchema(options.props, {
    title: `${identity.className} Chat`,
    messages: [],
  });
  return `'use strict';\n\nimport { ReactiveComponent } from '#reactive/component';\n\nexport default class ${identity.className} extends ReactiveComponent {\n  static key = '${identity.key}';\n  static props = ${indentJson(props, 2)};\n  static actions = ['send', 'clear'];\n\n  state(props = {}) {\n    return {\n      title: String(props.title || '${identity.className} Chat'),\n      draft: '',\n      messages: Array.isArray(props.messages) ? props.messages.map(normalizeMessage) : [],\n    };\n  }\n\n  computedState() {\n    return {\n      cannotSend: () => this.state.draft.trim().length === 0,\n      isEmpty: () => this.state.messages.length === 0,\n    };\n  }\n\n  send() {\n    const text = this.state.draft.trim();\n    if (!text) return;\n    const message = { id: createId(), text, sentAt: Date.now(), local: true };\n    this.state.messages = [...this.state.messages, message];\n    this.state.draft = '';\n    this.emit('${identity.key}:message', message);\n    return this.requestUpdate({ preserveScroll: true, preserveDirty: true });\n  }\n\n  clear() {\n    this.state.messages = [];\n    return this.requestUpdate({ preserveScroll: true, preserveDirty: true });\n  }\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('section');\n    section.className = 'card';\n    const body = document.createElement('div');\n    body.className = 'card-body d-grid gap-3';\n\n    const title = document.createElement('h2');\n    title.className = 'h4';\n    title.setAttribute('r-bind:text', 'title');\n\n    const log = document.createElement('ol');\n    log.className = 'list-group';\n    log.setAttribute('aria-live', 'polite');\n    log.setAttribute('aria-relevant', 'additions');\n    for (const message of this.state.messages) {\n      const item = document.createElement('li');\n      item.className = 'list-group-item';\n      item.setAttribute('data-key', message.id);\n      item.textContent = message.text;\n      log.appendChild(item);\n    }\n\n    const empty = document.createElement('p');\n    empty.className = 'text-body-secondary';\n    empty.setAttribute('r-show', 'isEmpty');\n    empty.textContent = 'No messages yet.';\n\n    const form = document.createElement('form');\n    form.className = 'd-flex gap-2';\n    form.setAttribute('r-on:submit.prevent', 'send');\n    const input = document.createElement('input');\n    input.className = 'form-control';\n    input.placeholder = 'Write a message';\n    input.setAttribute('aria-label', 'Message');\n    input.setAttribute('r-model.trim', 'draft');\n    const send = document.createElement('button');\n    send.type = 'submit';\n    send.className = 'btn btn-primary';\n    send.textContent = 'Send';\n    send.setAttribute('r-bind:disabled', 'cannotSend');\n    form.append(input, send);\n\n    const clear = document.createElement('button');\n    clear.type = 'button';\n    clear.className = 'btn btn-outline-danger justify-self-start';\n    clear.textContent = 'Clear';\n    clear.setAttribute('r-on:click', 'clear');\n    clear.setAttribute('r-bind:disabled', 'isEmpty');\n\n    body.append(title, log, empty, form, clear);\n    section.appendChild(body);\n    return section;\n  }\n}\n\nfunction normalizeMessage(message, index) {\n  if (message && typeof message === 'object') {\n    return {\n      id: String(message.id || createId()),\n      text: String(message.text || message.message || ''),\n      sentAt: Number(message.sentAt || Date.now()),\n      local: message.local === true,\n    };\n  }\n  return { id: \`initial-\${index}-\${createId()}\`, text: String(message ?? ''), sentAt: Date.now(), local: false };\n}\n\nfunction createId() {\n  return globalThis.crypto?.randomUUID?.() || \`message-\${Date.now()}-\${Math.random().toString(36).slice(2)}\`;\n}\n`;
}

function renderPairedClientTemplate(identity, template, options) {
  const clientName = `${identity.className}Client`;
  const defaults = template === 'counter'
    ? ['increment', 'decrement', 'reset']
    : options.actions;
  const serverActions = unique(defaults);
  const clientActions = serverActions.map((name) => `${name}Server`);
  const methods = serverActions.map((name) => `  async ${name}Server() {\n    await this.serverAction('${name}');\n    this.state.localCalls += 1;\n  }`).join('\n\n');

  return `'use strict';\n\nimport { LiveClientComponent } from '#reactive/live';\n\nexport default class ${clientName} extends LiveClientComponent {\n  static key = '${identity.key}-client';\n  static serverComponent = '${identity.key}';\n  static serverActions = ${JSON.stringify(serverActions, null, 2)};\n  static actions = ${JSON.stringify(clientActions, null, 2)};\n\n  state() {\n    return {\n      localCalls: 0,\n      lastServerRevision: null,\n      title: '${identity.className} client companion',\n    };\n  }\n\n${methods || "  async refreshServer() {\n    this.emit('live:refresh-requested', { component: this });\n  }"}\n\n  async reconcileServer(response) {\n    this.state.lastServerRevision = response?.snapshot?.rev ?? response?.data?.rev ?? null;\n  }\n\n  render() {\n    const document = this.host.ownerDocument;\n    const section = document.createElement('aside');\n    section.className = 'border rounded p-3 mt-3 bg-body-tertiary';\n    section.setAttribute('aria-label', '${identity.className} Live client companion');\n\n    const title = document.createElement('h3');\n    title.className = 'h6';\n    title.setAttribute('r-bind:text', 'title');\n\n    const connection = document.createElement('p');\n    connection.className = 'small mb-2';\n    connection.append(document.createTextNode('Connection: '));\n    const connectionValue = document.createElement('strong');\n    connectionValue.setAttribute('r-bind:text', 'liveConnection');\n    connection.appendChild(connectionValue);\n\n    const calls = document.createElement('p');\n    calls.className = 'small mb-2';\n    calls.append(document.createTextNode('Local bridge calls: '));\n    const callsValue = document.createElement('strong');\n    callsValue.setAttribute('r-bind:text', 'localCalls');\n    calls.appendChild(callsValue);\n\n    const controls = document.createElement('div');\n    controls.className = 'd-flex flex-wrap gap-2';\n${serverActions.map((name) => `    controls.appendChild(actionButton(document, '${name}Server', '${humanize(name)}'));`).join('\n')}\n\n    const pending = document.createElement('p');\n    pending.className = 'text-info small mt-2 mb-0';\n    pending.setAttribute('role', 'status');\n    pending.setAttribute('r-show', 'livePending');\n    pending.textContent = 'Waiting for the signed server response…';\n\n    const error = document.createElement('p');\n    error.className = 'text-danger small mt-2 mb-0';\n    error.setAttribute('role', 'alert');\n    error.setAttribute('r-show', 'liveError');\n    error.setAttribute('r-bind:text', 'liveError');\n\n    section.append(title, connection, calls, controls, pending, error);\n    return section;\n  }\n}\n\nfunction actionButton(document, action, label) {\n  const button = document.createElement('button');\n  button.type = 'button';\n  button.className = 'btn btn-sm btn-outline-primary';\n  button.textContent = \`Server \${label}\`;\n  button.setAttribute('r-on:click', action);\n  button.setAttribute('r-bind:disabled', 'livePending');\n  return button;\n}\n`;
}

function renderServerTemplate(identity, template, options) {
  const defaultActions = template === 'counter'
    ? ['increment', 'decrement', 'reset']
    : options.actions;
  const actions = unique(defaultActions);
  const countFields = template === 'counter';
  const actionMethods = actions.map((name) => {
    if (name === 'increment') return '  increment() { this.state.count += 1; }';
    if (name === 'decrement') return '  decrement() { this.state.count -= 1; }';
    if (name === 'reset') return '  reset() { this.state.count = 0; }';
    return `  async ${name}() {\n    return this;\n  }`;
  }).join('\n\n');

  return `'use strict';\n\nimport { LiveComponent } from '#live';\n\nexport default class ${identity.className} extends LiveComponent {\n  static key = '${identity.key}';\n  static view = 'live.${identity.view}';\n  static actions = ${JSON.stringify(actions, null, 2)};\n\n  static shouldPersist = false;\n  static persistScope = 'room';\n  static persistKey = null;\n  static persistFields = ${countFields ? "['count']" : 'null'};\n\n  static shouldBroadcast = false;\n  static broadcastRoom = null;\n  static broadcastFields = ${countFields ? "['count']" : 'null'};\n\n  async mount(props = {}) {\n    await super.mount(${countFields ? '{ count: 5, ...props }' : 'props'});\n${countFields ? "    const count = Number(this.state.count);\n    this.state.count = Number.isFinite(count) ? count : 0;\n" : ''}    return this;\n  }\n\n${actionMethods}\n}\n`;
}

function renderClientView(identity, options) {
  const props = Object.keys(options.props).length
    ? propsDefaults(options.props)
    : (options.template === 'counter'
      ? { count: 5, title: identity.className }
      : { title: identity.className });
  return `@extends('layouts.app')\n\n@section('title', '${identity.className}')\n\n@section('content')\n  <div\n    data-rn-component="${identity.key}"\n    data-rn-props='${escapeSingleQuotedJson(props)}'\n  ></div>\n@endsection\n\n@section('pagescript')\n  <script type="module" src="{{ asset('js/app/components/reactive/index.js') }}"></script>\n@endsection\n`;
}

function renderPairedLiveView(identity, template) {
  const body = template === 'counter'
    ? `<output aria-live="polite" aria-atomic="true">{{ count }}</output>\n  <button type="button" rn:click="decrement">−</button>\n  <button type="button" rn:click="increment">+</button>\n  <button type="button" rn:click="reset">Reset</button>`
    : `<div>{{ $slot || '' }}</div>`;
  return `<section>\n  ${body}\n\n  <div\n    raw-ignore\n    data-rn-component="${identity.key}-client"\n    data-rn-live-require-signature="true"\n    data-rn-props='{}'\n  ></div>\n</section>\n`;
}

function renderPairedPageView(identity) {
  return `@extends('layouts.live.app')\n\n@section('title', '${identity.className}')\n\n@section('content')\n  @live('${identity.key}', {}, { room: 'general' })\n@endsection\n\n@section('pagescript')\n  <script type="module" src="{{ asset('js/app/components/reactive/index.js') }}"></script>\n@endsection\n`;
}

function normalizeTemplate(value) {
  const name = String(value || 'blank').trim().toLowerCase();
  if (!TEMPLATES.has(name)) {
    throw Object.assign(new Error(`Unknown reactive component template: ${name}`), {
      code: 'REACTIVE_SCAFFOLD_TEMPLATE_INVALID',
      templates: [...TEMPLATES],
    });
  }
  return name;
}

function normalizeActions(value) {
  const list = value == null || value === false
    ? []
    : (Array.isArray(value) ? value : String(value).split(','));
  return unique(list.map((item) => String(item).trim()).filter(Boolean).map((name) => {
    if (!SAFE_ACTION.test(name) || BLOCKED_NAMES.has(name)) {
      throw Object.assign(new Error(`Invalid reactive component action: ${name}`), {
        code: 'REACTIVE_SCAFFOLD_ACTION_INVALID',
        action: name,
      });
    }
    return name;
  }));
}

function normalizeProps(value) {
  if (value == null || value === false || value === '') return Object.create(null);
  if (Array.isArray(value)) {
    return Object.fromEntries(value.map((name) => [normalizePropName(name), null]));
  }
  if (typeof value === 'string') {
    return Object.fromEntries(
      value.split(',').map((name) => name.trim()).filter(Boolean).map((name) => [normalizePropName(name), null]),
    );
  }
  if (typeof value !== 'object') {
    throw Object.assign(new Error('Reactive component props must be an object, array, or comma-separated string.'), {
      code: 'REACTIVE_SCAFFOLD_PROPS_INVALID',
    });
  }
  const out = Object.create(null);
  for (const [name, defaultValue] of Object.entries(value)) {
    out[normalizePropName(name)] = defaultValue;
  }
  return out;
}

function normalizePropName(value) {
  const name = String(value || '').trim();
  if (!SAFE_ACTION.test(name) || BLOCKED_NAMES.has(name)) {
    throw Object.assign(new Error(`Invalid reactive component prop: ${name}`), {
      code: 'REACTIVE_SCAFFOLD_PROP_INVALID',
      prop: name,
    });
  }
  return name;
}

function propsSchema(input, defaults) {
  const source = { ...defaults, ...input };
  const schema = Object.create(null);
  for (const [name, value] of Object.entries(source)) {
    schema[name] = {
      type: inferTypeName(value),
      default: value,
    };
  }
  return schema;
}

function propsDefaults(input) {
  return Object.fromEntries(Object.entries(input).map(([name, value]) => [name, value]));
}

function inferTypeName(value) {
  if (typeof value === 'number') return 'Number';
  if (typeof value === 'boolean') return 'Boolean';
  if (Array.isArray(value)) return 'Array';
  if (value && typeof value === 'object') return 'Object';
  return 'String';
}

function indentJson(value, spaces) {
  const raw = JSON.stringify(value, (_key, item) => item, 2)
    .replace(/"type": "(String|Number|Boolean|Array|Object)"/g, '"type": $1');
  return raw.split('\n').map((line, index) => index === 0 ? line : `${' '.repeat(spaces)}${line}`).join('\n');
}

function escapeSingleQuotedJson(value) {
  return JSON.stringify(value).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function humanize(value) {
  return String(value).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_:]+/g, ' ').replace(/^./, (char) => char.toUpperCase());
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeRoutePath(value) {
  const text = String(value || '/').trim();
  if (!text.startsWith('/') || text.includes('..') || /[\0-\x1F\x7F]/.test(text)) {
    throw Object.assign(new Error(`Invalid route path: ${text}`), {
      code: 'REACTIVE_SCAFFOLD_ROUTE_INVALID',
    });
  }
  return text.replace(/\/{2,}/g, '/');
}

function safeJoin(root, relative) {
  const absolute = path.resolve(root, relative);
  const relation = path.relative(root, absolute);
  if (relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error(`Scaffold path escapes application root: ${relative}`);
  }
  return absolute;
}

async function pathExists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

function toPascal(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toKebab(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
}

export default ReactiveComponentScaffolder;
