'use strict';

import {
  ViewComposerDefinition,
} from '#view/studio/index.js';

export default class DocumentationSidebarComposer
  extends ViewComposerDefinition {
  static id =
    'documentation-sidebar';

  static views =
    Object.freeze([
      'docs.*',
      'layouts.documentation',
    ]);

  static async compose(
    view,
    context = {},
  ) {
    context.signal?.throwIfAborted?.();

    const repository =
      context.app?.resolve?.(
        'documentation.repository',
      );

    const navigation =
      await repository?.navigation?.({
        signal:
          context.signal,
      });

    return {
      view,
      documentationNavigation:
        navigation || [],
    };
  }
}
