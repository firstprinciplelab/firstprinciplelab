'use strict';

const state = window.__rnSdspaFixtureState = window.__rnSdspaFixtureState || {
  mounts: 0,
  unmounts: 0,
};

const module = {
  async mount(context) {
    state.mounts += 1;
    context.target?.setAttribute('data-rn-fixture-mounted', String(state.mounts));
    return () => {
      state.unmounts += 1;
    };
  },

  async unmount() {
    state.unmounts += 1;
  },
};

window.RawNode?.sdspa?.registerPageModule?.('acceptance-fixture', module);
