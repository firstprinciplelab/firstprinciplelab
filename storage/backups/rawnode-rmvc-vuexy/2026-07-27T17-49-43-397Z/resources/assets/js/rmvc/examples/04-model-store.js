'use strict';

import { Model, createStore } from '#mvc';

const store = createStore({
  profile: 'enterprise',
  defaults: { theme: 'dark' },
  app: { persist: true, broadcast: true },
  models: { maxItems: 10_000, ttl: 300_000 },
  vault: false,
});

class Article extends Model {
  static endpoint = '/api/articles';
  static routeKeyName = 'slug';
  static fillable = ['title', 'slug', 'body', 'published'];
  static casts = { published: 'boolean', created_at: 'date' };
  static hidden = ['internal_notes'];
}

Article.useStore(store).identity({ enabled: true, maxItems: 10_000 });
Article.bindParam('article', { routeParam: 'article', where: /^[a-z0-9-]+$/i });

const article = Article.make({
  title: 'RawNode Reactive MVC',
  slug: 'rawnode-reactive-mvc',
  body: 'Frontend MVC with primitive browser APIs.',
  published: false,
});

await article.save({
  retries: 2,
  idempotencyKey: crypto.randomUUID(),
});

article.title = 'RawNode Reactive MVC — Enterprise';
console.log(article.isDirty('title')); // true
console.log(article.getChanges());
article.rollback();

const articles = await Article.query()
  .where('published', true)
  .orderBy('created_at', 'desc')
  .limit(20)
  .get({ cache: true });

await store.transaction(async () => {
  store.set('theme', 'dark');
  store.set('articleCount', articles.length);
});
