'use strict';

export default function DefaultStory() {
  return {
    data: {
      appName: process.env.APP_NAME || 'RawNode',
      to: 'preview@example.test',
      user: { name: 'Ada Lovelace', email: 'ada@example.test' },
      actionUrl: 'https://example.test/action',
      idempotencyKey: 'platform-welcome:preview:default',
    },
    context: { locale: 'en', theme: 'default', tenant: null },
    metadata: { scenario: 'default' },
  };
}
