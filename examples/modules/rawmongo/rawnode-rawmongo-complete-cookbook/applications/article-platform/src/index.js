import { pathToFileURL } from 'node:url';
import { MongoClient } from '#rawmongo';
import { MemoryMongoClient } from '#rawmongo/testing';
import { Article } from './models/Article.js';
import { Comment } from './models/Comment.js';
import { Tag } from './models/Tag.js';
import { User } from './models/User.js';
import { ArticleRepository } from './repositories/ArticleRepository.js';
import { StoreArticleRequest } from './requests/StoreArticleRequest.js';
import { ArticleService } from './services/ArticleService.js';
import { ArticleController } from './controllers/ArticleController.js';

export async function createArticlePlatform(options = {}) {
  const client = options.client || (options.uri
    ? new MongoClient(options.uri, { profile: options.profile || 'enterprise' })
    : new MemoryMongoClient({ defaultDb: options.database || 'article_platform' }));
  await client.connect();
  const database = options.database || 'article_platform';
  for (const model of [User, Article, Tag, Comment]) {
    model.setClient(client); model.setDatabase(database);
  }
  User.models = { Article };
  const repository = new ArticleRepository();
  const request = new StoreArticleRequest();
  const service = new ArticleService(repository, options.events || null);
  const controller = new ArticleController({ repository, request, service });
  return {
    client, database, models: { User, Article, Tag, Comment }, repository, request, service, controller,
    async close() { await client.close?.({ force: true }); },
  };
}

export async function main() {
  const app = await createArticlePlatform();
  try {
    const author = await User.create({ name: 'Ada Lovelace', email: 'ada@example.test' });
    const article = await app.service.create({
      author_id: String(author.id), title: 'RawMongo Architecture', slug: 'rawmongo-architecture',
      excerpt: 'A source-verified persistence platform.', body: 'RawMongo combines a driver, ORM, enterprise persistence, migrations, and Studio.',
    });
    await app.service.publish(article);
    const found = await app.repository.bySlug('rawmongo-architecture');
    process.stdout.write(`${JSON.stringify({ ok: true, article: found.toObject() }, null, 2)}\n`);
  } finally { await app.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();

export { User, Article, Tag, Comment, ArticleRepository, StoreArticleRequest, ArticleService, ArticleController };
