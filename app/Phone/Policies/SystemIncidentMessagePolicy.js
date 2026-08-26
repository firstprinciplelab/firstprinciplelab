'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class SystemIncidentMessagePolicy {
  evaluate() {
    return PhoneMessagePolicy.create({ category: 'operational', maxSegments: 3, requireIdempotency: true });
  }
}
