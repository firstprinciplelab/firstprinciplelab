'use strict';

import {
  ViewHelperDefinition,
} from '#view/studio/index.js';

export default class CurrencyHelper extends ViewHelperDefinition {
  static id = 'currency';

  static name = 'currency';

  static pure = true;

  static handle(value,currency = 'USD',locale = 'en-US') {
    const amount = Number(value);

    if (!Number.isFinite(amount)) {
      return '';
    }

    return new Intl.NumberFormat(
      locale,
      {
        style: 'currency',
        currency,
      },
    ).format(amount);
  }
}
