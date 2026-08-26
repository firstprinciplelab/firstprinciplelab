'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class PaymentReceiptMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'transactional', maxSegments: 3, requireIdempotency: true });
  }
}
