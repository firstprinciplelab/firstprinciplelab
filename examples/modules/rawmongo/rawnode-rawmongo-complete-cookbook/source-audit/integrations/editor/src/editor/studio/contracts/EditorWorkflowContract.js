'use strict';

import { deepFreeze, isPlainObject } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorWorkflowContract {
  constructor(options = {}) {
    const states = Array.isArray(options.states) ? options.states.map(String) : ['draft', 'in_review', 'changes_requested', 'approved', 'published', 'archived'];
    if (!states.length || new Set(states).size !== states.length) throw new EditorStudioValidationError('Editor workflow states must be unique and non-empty.');
    this.states = Object.freeze(states);
    this.initial = String(options.initial || states[0]);
    if (!states.includes(this.initial)) throw new EditorStudioValidationError(`Workflow initial state [${this.initial}] is not declared.`);
    const transitions = isPlainObject(options.transitions) ? options.transitions : defaultTransitions(states);
    const normalized = Object.create(null);
    for (const [from, targets] of Object.entries(transitions)) {
      if (!states.includes(from)) throw new EditorStudioValidationError(`Workflow transition source [${from}] is not declared.`);
      const list = Array.isArray(targets) ? targets.map(String) : [];
      for (const target of list) if (!states.includes(target)) throw new EditorStudioValidationError(`Workflow transition target [${target}] is not declared.`);
      normalized[from] = Object.freeze(Array.from(new Set(list)));
    }
    this.transitions = deepFreeze(normalized);
    this.requireReason = options.requireReason !== false;
    this.publishStates = Object.freeze((options.publishStates || ['approved']).map(String));
    this.archiveStates = Object.freeze((options.archiveStates || ['archived']).map(String));
    Object.freeze(this);
  }

  static create(options = {}) { return options instanceof EditorWorkflowContract ? options : new EditorWorkflowContract(options); }
  can(from, to) { return (this.transitions[String(from)] || []).includes(String(to)); }
  assert(from, to) {
    if (!this.can(from, to)) throw new EditorStudioValidationError(`Editor workflow cannot transition from [${from}] to [${to}].`, { code: 'EDITOR_WORKFLOW_TRANSITION_INVALID', details: { from, to } });
    return true;
  }
  toJSON() { return { states: this.states, initial: this.initial, transitions: this.transitions, requireReason: this.requireReason, publishStates: this.publishStates, archiveStates: this.archiveStates }; }
}

function defaultTransitions(states) {
  const known = {
    draft: ['in_review', 'archived'],
    in_review: ['changes_requested', 'approved', 'draft', 'archived'],
    changes_requested: ['draft', 'in_review', 'archived'],
    approved: ['published', 'draft', 'archived'],
    published: ['draft', 'archived'],
    archived: ['draft'],
  };
  const output = {};
  for (const state of states) output[state] = (known[state] || states.filter((target) => target !== state)).filter((target) => states.includes(target));
  return output;
}

export default EditorWorkflowContract;
