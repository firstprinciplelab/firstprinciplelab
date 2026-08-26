'use strict';

// resources/assets/js/app/pages/PostPage.js
export default Object.freeze({
  name: 'post',
  path: '/post',
  async load({ signal } = {}) {
    if (signal?.aborted) throw signal.reason;
    return Object.freeze({ title: 'Post' });
  },
  head: Object.freeze({ title: 'Post — RawNode' }),
});
