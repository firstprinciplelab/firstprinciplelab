'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class OrderReadyMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'notification', maxSegments: 3, requireIdempotency: true });
  }
}
