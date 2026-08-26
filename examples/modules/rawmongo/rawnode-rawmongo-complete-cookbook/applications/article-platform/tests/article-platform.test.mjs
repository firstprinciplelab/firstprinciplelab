import test from 'node:test';
import assert from 'node:assert/strict';
import { createArticlePlatform, User } from '../src/index.js';

test('article platform creates, publishes, queries, and soft-deletes an article', async () => {
  const app = await createArticlePlatform();
  try {
    const user = await User.create({ name: 'Grace Hopper', email: 'grace@example.test' });
    const article = await app.service.create({
      author_id: String(user.id), title: 'Compiler Notes', slug: 'compiler-notes',
      body: 'A complete body that passes the source-verified validation rules.',
    });
    await app.service.publish(article);
    const found = await app.repository.bySlug('compiler-notes');
    assert.equal(found.get('status'), 'published');
    await app.service.softDelete(found);
    assert.ok(found.get('deleted_at') instanceof Date);
    await app.service.restore(found);
    assert.equal(found.get('deleted_at'), null);
  } finally { await app.close(); }
});
