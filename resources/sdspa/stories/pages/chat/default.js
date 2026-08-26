'use strict';

export default Object.freeze({
  subject: "chat",
  name: "default",
  url: "/chat",
  method: 'GET',
  variables: {
    title: "Chat",
    content: 'Deterministic SDSPA story.',
  },
  state: {},
  expected: { status: 200 },
});
