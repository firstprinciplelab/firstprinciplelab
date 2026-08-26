'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class ProductAnnouncementMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'marketing', maxSegments: 3, requireIdempotency: true });
  }
}
