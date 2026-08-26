'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class NewLoginMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'security', maxSegments: 3, requireIdempotency: true });
  }
}
