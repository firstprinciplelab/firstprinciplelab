'use strict';

export class ViewPresetRegistry {
  constructor() {
    this.presets =
      new Map();

    for (
      const preset
      of [
        {
          id: 'page',
          format: 'rnv',
          withLayout: false,
        },
        {
          id: 'component',
          format: 'rnv',
          slots: ['default'],
        },
        {
          id: 'documentation',
          format: 'docs',
          withLayout: true,
          withMarkdown: true,
        },
        {
          id: 'mail',
          format: 'rnv',
          withLayout: true,
          universal: false,
        },
        {
          id: 'dashboard',
          format: 'rnv',
          withLayout: true,
          universal: true,
        },
        {
          id: 'authentication',
          format: 'rnv',
          withLayout: true,
          universal: false,
        },
        {
          id: 'universal',
          format: 'rnv',
          universal: true,
        },
        {
          id: 'tenant',
          format: 'rnv',
          tenantAware: true,
        },
      ]
    ) {
      this.register(preset);
    }
  }

  register(preset) {
    const id =
      String(preset?.id || '').trim();

    if (!id) {
      throw new TypeError(
        'View preset requires an id.',
      );
    }

    const normalized =
      Object.freeze({
        ...preset,
        id,
      });

    this.presets.set(
      id,
      normalized,
    );

    return normalized;
  }

  get(id) {
    return this.presets.get(
      String(id),
    ) || null;
  }

  all() {
    return [
      ...this.presets.values(),
    ].sort(
      (left, right) => (
        left.id.localeCompare(
          right.id,
        )
      ),
    );
  }
}

export default ViewPresetRegistry;
