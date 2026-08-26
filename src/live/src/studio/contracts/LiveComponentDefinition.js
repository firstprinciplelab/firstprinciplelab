'use strict';

import { freeze, kebab, pascal } from '../support/index.js';
import { LiveVariableContract } from './LiveVariableContract.js';

const TYPES = new Set(['component', 'form', 'page', 'layout', 'nested', 'stream', 'upload', 'collaboration', 'wizard', 'compound']);
const OWNERS = new Set(['server', 'hybrid']);
const STATES = new Set(['ephemeral', 'session', 'persistent', 'clustered']);

export class LiveComponentDefinition {
  constructor(input = {}) {
    this.name = pascal(input.name || input.id || 'LiveComponent');
    this.id = kebab(input.id || this.name);
    this.key = String(input.key || this.id);
    this.type = String(input.type || 'component').toLowerCase();
    if (!TYPES.has(this.type)) throw new TypeError(`Unsupported Live definition type [${this.type}].`);
    this.version = String(input.version || '1.0.0');
    this.source = input.source ? String(input.source) : null;
    this.view = input.view ? String(input.view) : `live.${this.id}`;
    this.viewFormat = String(input.viewFormat || (this.view.endsWith('.md') ? 'markdown' : 'rnv')).toLowerCase();
    this.stateOwner = String(input.stateOwner || 'server').toLowerCase();
    if (!OWNERS.has(this.stateOwner)) throw new TypeError(`Unsupported state owner [${this.stateOwner}].`);
    this.state = String(input.state || input.persistence || 'ephemeral').toLowerCase();
    if (!STATES.has(this.state)) throw new TypeError(`Unsupported Live state policy [${this.state}].`);
    this.props = freeze({ ...(input.props || {}) });
    this.actions = freeze({ ...(input.actions || {}) });
    this.listeners = freeze({ ...(input.listeners || {}) });
    this.children = freeze([...(input.children || [])]);
    this.middleware = freeze([...(input.middleware || [])]);
    this.variables = input.variables instanceof LiveVariableContract
      ? input.variables
      : new LiveVariableContract(input.variables || {}, input.variableOptions || {});
    this.room = freeze({ default: null, presence: false, membership: true, ...(input.room || {}) });
    this.broadcast = freeze({ enabled: false, scope: 'room', ...(input.broadcast || {}) });
    this.persistence = freeze({ enabled: this.state !== 'ephemeral', scope: this.state, key: null, ...(input.persistenceConfig || {}) });
    this.companion = freeze({ enabled: false, module: null, ...(input.companion || {}) });
    this.layout = input.layout ? String(input.layout) : null;
    this.page = freeze({ enabled: ['page', 'layout'].includes(this.type), sdspa: false, target: '#app', ...(input.page || {}) });
    this.security = freeze({ explicitActions: true, signedSnapshots: true, defaultDenyRooms: true, ...(input.security || {}) });
    this.limits = freeze({ maxStateBytes: 1048576, maxHtmlBytes: 2097152, maxTreeDepth: 32, maxChildren: 1000, ...(input.limits || {}) });
    this.tags = freeze([...(input.tags || [])].map(String));
    this.metadata = freeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }

  toJSON() {
    return {
      schemaVersion: 1,
      name: this.name, id: this.id, key: this.key, type: this.type, version: this.version,
      source: this.source, view: this.view, viewFormat: this.viewFormat,
      stateOwner: this.stateOwner, state: this.state, props: this.props,
      actions: this.actions, listeners: this.listeners, children: this.children,
      middleware: this.middleware, variables: this.variables.describe(), room: this.room,
      broadcast: this.broadcast, persistence: this.persistence, companion: this.companion,
      layout: this.layout, page: this.page, security: this.security, limits: this.limits,
      tags: this.tags, metadata: this.metadata,
    };
  }
}

export default LiveComponentDefinition;
