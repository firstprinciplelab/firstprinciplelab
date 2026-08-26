'use strict';

/**
 * Mount after the destination article exists in #app.
 */
export async function mount({
  root,
  page,
  descriptor,
  navigationId,
  props,
}) {
  if (!root) return null;

  const selectors = [];

  if (props.highlightPhases === true) {
    for (
      const element of root.querySelectorAll(
        '[data-sdspa-phase]',
      )
    ) {
      element.classList.add(
        'docs-sdspa-phase-active',
      );

      selectors.push(element);
    }
  }

  root.dataset.sdspaLifecycleModule =
    descriptor.id;

  root.dataset.sdspaNavigationId =
    String(navigationId || '');

  root.dispatchEvent(
    new CustomEvent(
      'docs:sdspa:lifecycle:mounted',
      {
        bubbles: true,

        detail: {
          pageId:
            page.id,

          moduleId:
            descriptor.id,

          navigationId,
        },
      },
    ),
  );

  /*
   * The returned cleanup belongs to this exact activation.
   */
  return async function cleanup() {
    for (const element of selectors) {
      element.classList.remove(
        'docs-sdspa-phase-active',
      );
    }

    delete root.dataset.sdspaLifecycleModule;
    delete root.dataset.sdspaNavigationId;
  };
}

/**
 * Fallback hook when mount() did not return cleanup.
 */
export async function unmount({ root }) {
  root
    ?.querySelectorAll?.(
      '.docs-sdspa-phase-active',
    )
    .forEach((element) => {
      element.classList.remove(
        'docs-sdspa-phase-active',
      );
    });
}