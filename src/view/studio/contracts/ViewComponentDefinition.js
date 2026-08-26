'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewComponentDefinition
  extends ViewDefinition {
  static kind = 'component';
  static tagName = null;
  static props = Object.freeze({});
  static slots = Object.freeze([
    'default',
  ]);
  static universal = false;
  static browserModule = null;

  static describe() {
    const base = super.describe();

    const tagName =
      String(
        this.tagName
        || base.id.replaceAll('.', '-'),
      ).toLowerCase();

    if (
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/
        .test(tagName)
    ) {
      throw new TypeError(
        `View component [${base.id}] requires a custom-element-compatible tagName.`,
      );
    }

    return deepFreeze({
      ...base,
      tagName,
      props: {
        ...(this.props || {}),
      },
      slots:
        normalizeStringList(
          this.slots,
        ),
      universal:
        this.universal === true,
      browserModule:
        this.browserModule == null
          ? null
          : String(
              this.browserModule,
            ),
    });
  }
}

export default ViewComponentDefinition;
