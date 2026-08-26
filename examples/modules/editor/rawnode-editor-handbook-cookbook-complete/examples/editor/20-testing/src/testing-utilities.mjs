'use strict';

import {
  DeterministicEditorIdGenerator,
  FakeClock,
  createEditorTestHarness,
} from 'rawnode/editor/testing';

export function createDeterministicEditorFixture() {
  const clock = new FakeClock('2026-07-31T00:00:00.000Z');
  const idGenerator = new DeterministicEditorIdGenerator({ seed: 'cookbook' });
  const harness = createEditorTestHarness({ clock, idGenerator });
  return { clock, idGenerator, harness };
}

export default createDeterministicEditorFixture;
