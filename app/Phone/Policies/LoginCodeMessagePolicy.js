'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class LoginCodeMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'verification', maxSegments: 1, requireIdempotency: true });
  }
}
