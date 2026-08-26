'use strict';


import { createStore } from '#mvc';

export function createPostStore(initialState = {}) {
  const store = createStore({
    items: [],
    selected: null,
    loading: false,
    error: null,
    ...initialState,
  });

  return store;
}

export default createPostStore;
