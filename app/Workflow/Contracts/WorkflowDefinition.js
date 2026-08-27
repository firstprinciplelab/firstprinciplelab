'use strict';

import {
  deepFreeze,
  requiredString,
  sha256,
  stableValue,
  uniqueStrings,
} from '../Support/canonical.js';
import { WorkflowConfigurationError } from '../Errors/WorkflowErrors.js';

export class WorkflowDefinition {
  constructor(input = {}) {
    this.id = requiredString(input.id, 'workflow definition id');
    this.version = requiredString(input.version || '1.0.0', 'workflow definition version');
    this.domain = requiredString(input.domain, 'workflow definition domain');
    this.title = requiredString(input.title, 'workflow definition title');
    this.initialState = requiredString(input.initialState, 'workflow initial state');
    this.states = Object.freeze(normalizeStates(input.states));
    this.transitions = Object.freeze(normalizeTransitions(input.transitions));
    this.visibility = deepFreeze({ ...(input.visibility || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });

    if (!this.states[this.initialState]) {
      throw new WorkflowConfigurationError(
        `Initial state '${this.initialState}' is not declared.`,
        { code: 'WORKFLOW_INITIAL_STATE_UNKNOWN' },
      );
    }

    for (const transition of Object.values(this.transitions)) {
      for (const state of transition.from) {
        if (!this.states[state]) {
          throw new WorkflowConfigurationError(
            `Transition '${transition.id}' references unknown source state '${state}'.`,
          );
        }
      }
      if (!this.states[transition.to]) {
        throw new WorkflowConfigurationError(
          `Transition '${transition.id}' references unknown destination state '${transition.to}'.`,
        );
      }
    }

    this.fingerprint = sha256(stableValue({
      id: this.id,
      version: this.version,
      domain: this.domain,
      initialState: this.initialState,
      states: this.states,
      transitions: this.transitions,
      visibility: this.visibility,
      metadata: this.metadata,
    }));

    deepFreeze(this);
  }

  key() {
    return `${this.id}@${this.version}`;
  }

  state(id) {
    return this.states[String(id)] || null;
  }

  transition(id) {
    return this.transitions[String(id)] || null;
  }

  transitionsFrom(state) {
    return Object.values(this.transitions)
      .filter((item) => item.from.includes(String(state)));
  }

  toJSON() {
    return {
      id: this.id,
      version: this.version,
      domain: this.domain,
      title: this.title,
      initialState: this.initialState,
      states: this.states,
      transitions: this.transitions,
      visibility: this.visibility,
      metadata: this.metadata,
      fingerprint: this.fingerprint,
    };
  }
}

function normalizeStates(input) {
  const output = Object.create(null);
  const source = Array.isArray(input)
    ? Object.fromEntries(input.map((value) => [
        typeof value === 'string' ? value : value.id,
        value,
      ]))
    : input || {};

  for (const [key, raw] of Object.entries(source)) {
    const value = typeof raw === 'string' ? { label: raw } : raw || {};
    const id = requiredString(value.id || key, 'workflow state id');
    if (output[id]) {
      throw new WorkflowConfigurationError(`Duplicate workflow state '${id}'.`);
    }

    output[id] = deepFreeze({
      id,
      label: String(value.label || id.replaceAll('_', ' ')),
      terminal: value.terminal === true,
      publicStatus: value.publicStatus == null ? null : String(value.publicStatus),
      tone: String(value.tone || 'neutral'),
      metadata: { ...(value.metadata || {}) },
    });
  }

  return output;
}

function normalizeTransitions(input) {
  const output = Object.create(null);
  const source = Array.isArray(input)
    ? Object.fromEntries(input.map((value) => [value.id, value]))
    : input || {};

  for (const [key, raw] of Object.entries(source)) {
    const value = raw || {};
    const id = requiredString(value.id || key, 'workflow transition id');
    if (output[id]) {
      throw new WorkflowConfigurationError(`Duplicate workflow transition '${id}'.`);
    }

    output[id] = deepFreeze({
      id,
      label: String(value.label || id.replaceAll('_', ' ')),
      from: uniqueStrings(value.from),
      to: requiredString(value.to, `workflow transition '${id}' destination`),
      roles: uniqueStrings(value.roles),
      permission: value.permission == null ? null : String(value.permission),
      requirements: uniqueStrings(value.requirements),
      effect: { ...(value.effect || {}) },
      task: value.task ? { ...value.task } : null,
      reasonRequired: value.reasonRequired === true,
      destructive: value.destructive === true,
      metadata: { ...(value.metadata || {}) },
    });

    if (!output[id].from.length) {
      throw new WorkflowConfigurationError(
        `Transition '${id}' requires at least one source state.`,
      );
    }
  }

  return output;
}

export default WorkflowDefinition;
