'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors } from '../../index.js';

test('themes support inheritance, switching, validation, and semantic roles', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    colors.defineTheme('company', {
      extends: 'default',
      roles: { brand: ['bold', { fg: '#ff3366' }] },
    });
    colors.useTheme('company');
    assert.equal(colors.themesList().some((theme) => theme.name === 'company' && theme.active), true);
    assert.equal(colors.strip(colors.role('brand')('RawNode')), 'RawNode');
    assert.equal(colors.validateTheme('company').ok, true);
  } finally {
    await colors.dispose();
  }
});
