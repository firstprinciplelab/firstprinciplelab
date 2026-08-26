'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import AlertComponent
  from '../../../app/View/Components/AlertComponent.js';

test(
  'AlertComponent exposes a stable contract',
  () => {
    const contract =
      AlertComponent.describe();

    assert.equal(
      contract.kind,
      'component',
    );

    assert.equal(
      contract.tagName,
      'rn-alert',
    );
  },
);
