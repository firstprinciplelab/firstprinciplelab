'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LIVE_AUTO_DISABLED_ATTR,
  LIVE_AUTO_DISABLED_COUNT_ATTR,
  clearLiveAutoDisabledTargets,
  setLiveTargetDisabled,
} from '../../resources/assets/js/live/ui/LiveLoadingState.js';

class FakeElement {
  constructor(tagName = 'DIV', children = []) {
    this.tagName = tagName;
    this.children = children;
    this.attributes = new Map();
  }
  hasAttribute(name) { return this.attributes.has(String(name)); }
  getAttribute(name) { return this.attributes.get(String(name)) ?? null; }
  setAttribute(name, value = '') { this.attributes.set(String(name), String(value)); }
  removeAttribute(name) { this.attributes.delete(String(name)); }
  querySelectorAll(selector) {
    if (selector !== `[${LIVE_AUTO_DISABLED_ATTR}]`) return [];
    const matches = [];
    const visit = (node) => {
      for (const child of node.children || []) {
        if (child.hasAttribute(LIVE_AUTO_DISABLED_ATTR)) matches.push(child);
        visit(child);
      }
    };
    visit(this);
    return matches;
  }
}

test('loading-owned disabled state is reference counted and released', () => {
  const button = new FakeElement('BUTTON');
  assert.equal(setLiveTargetDisabled(button, true), true);
  assert.equal(setLiveTargetDisabled(button, true), true);
  assert.equal(button.hasAttribute('disabled'), true);
  assert.equal(button.getAttribute(LIVE_AUTO_DISABLED_COUNT_ATTR), '2');

  assert.equal(setLiveTargetDisabled(button, false), true);
  assert.equal(button.hasAttribute('disabled'), true);
  assert.equal(button.getAttribute(LIVE_AUTO_DISABLED_COUNT_ATTR), '1');

  assert.equal(setLiveTargetDisabled(button, false), true);
  assert.equal(button.hasAttribute('disabled'), false);
  assert.equal(button.hasAttribute(LIVE_AUTO_DISABLED_ATTR), false);
});

test('application-disabled controls are never claimed or re-enabled by Live', () => {
  const button = new FakeElement('BUTTON');
  button.setAttribute('disabled', 'disabled');
  assert.equal(setLiveTargetDisabled(button, true), false);
  assert.equal(button.hasAttribute(LIVE_AUTO_DISABLED_ATTR), false);
  assert.equal(setLiveTargetDisabled(button, false), false);
  assert.equal(button.hasAttribute('disabled'), true);
});

test('component cleanup clears every loading-owned disabled target', () => {
  const first = new FakeElement('BUTTON');
  const second = new FakeElement('INPUT');
  const root = new FakeElement('SECTION', [first, second]);
  setLiveTargetDisabled(first, true);
  setLiveTargetDisabled(second, true);

  assert.equal(clearLiveAutoDisabledTargets(root), 2);
  assert.equal(first.hasAttribute('disabled'), false);
  assert.equal(second.hasAttribute('disabled'), false);
});

test('browser engine keeps the action target and releases it on every completion path', async () => {
  const source = await readFile(new URL('../../resources/assets/js/live.js', import.meta.url), 'utf8');
  assert.match(source, /component,\s*\n\s*target,/);
  assert.match(source, /_setLoading\(component, p\.target \|\| null, false\)/);
  assert.match(source, /clearLiveAutoDisabledTargets\(component\)/);
  assert.match(source, /setLiveTargetDisabled\(target, false\)/);
  assert.doesNotMatch(source, /if \(on\) target\.setAttribute\("disabled", "disabled"\)/);
});
