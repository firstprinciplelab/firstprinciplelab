'use strict';

const REGISTRY_KEY = '__rawnodeSdspaPageModules';
const MODULE_NAME = (
  '/assets/js/pages/nested-live-communication.js'
);

let activeController = null;

export function mount(context = {}) {
  activeController?.abort();

  const controller = new AbortController();
  activeController = controller;

  const root = (
    context.root
    || context.target
    || context.targetElement
    || document
  );

  const RawNode = globalThis.RawNode || {};

  RawNode.join?.('public.examples.nested-rnv');

  root.addEventListener(
    'nested-rnv:child-event',
    (event) => {
      const detail = safeDetail(event.detail);

      if (!detail.parentId) return;

      void callComponent(
        RawNode,
        detail.parentId,
        'recordChildEvent',
        [detail],
      );
    },
    {
      signal: controller.signal,
    },
  );

  root.addEventListener(
    'nested-rnv:parent-event',
    (event) => {
      const detail = safeDetail(event.detail);

      if (!detail.rootId) return;

      void callComponent(
        RawNode,
        detail.rootId,
        'recordDescendantEvent',
        [detail],
      );
    },
    {
      signal: controller.signal,
    },
  );

  root.addEventListener(
    'nested-rnv:signal-request',
    (event) => {
      const detail = (
        event.detail
        && typeof event.detail === 'object'
      )
        ? event.detail
        : {};

      const room = String(
        detail.room || '',
      ).slice(0, 256);

      const name = String(
        detail.event || '',
      ).slice(0, 128);

      const data = (
        detail.data
        && typeof detail.data === 'object'
      )
        ? detail.data
        : {};

      if (
        !room
        || !name
        || typeof RawNode.signal !== 'function'
      ) {
        return;
      }

      RawNode.signal(room, name, data);
    },
    {
      signal: controller.signal,
    },
  );

  return () => controller.abort();
}

export function unmount() {
  activeController?.abort();
  activeController = null;
}

export const pageModule = Object.freeze({
  mount,
  unmount,
});

const RawNode = (
  globalThis.RawNode = globalThis.RawNode || {}
);

if (!(RawNode[REGISTRY_KEY] instanceof Map)) {
  RawNode[REGISTRY_KEY] = new Map();
}

RawNode[REGISTRY_KEY].set(
  MODULE_NAME,
  pageModule,
);

RawNode.sdspa?.registerPageModule?.(
  MODULE_NAME,
  pageModule,
);

export default pageModule;

async function callComponent(
  RawNode,
  componentId,
  action,
  params,
) {
  try {
    if (typeof RawNode.callOperation === 'function') {
      return await RawNode.callOperation(
        componentId,
        action,
        params,
        {
          batch: false,
          idempotent: true,
        },
      );
    }

    if (typeof RawNode.call === 'function') {
      return RawNode.call(
        componentId,
        action,
        params,
        {
          idempotent: true,
        },
      );
    }

    return false;
  } catch (error) {
    console.error(
      '[Nested RNV example] Component call failed.',
      error,
    );

    return false;
  }
}

function safeDetail(input) {
  const detail = (
    input
    && typeof input === 'object'
  )
    ? input
    : {};

  return {
    metricId: String(
      detail.metricId || '',
    ).slice(0, 128),

    label: String(
      detail.label || '',
    ).slice(0, 256),

    localClicks: Math.max(
      0,
      Number(detail.localClicks) || 0,
    ),

    childId: String(
      detail.childId || '',
    ).slice(0, 256),

    parentId: String(
      detail.parentId || '',
    ).slice(0, 256),

    rootId: String(
      detail.rootId || '',
    ).slice(0, 256),

    at: Number.isFinite(Number(detail.at))
      ? Number(detail.at)
      : Date.now(),
  };
}
