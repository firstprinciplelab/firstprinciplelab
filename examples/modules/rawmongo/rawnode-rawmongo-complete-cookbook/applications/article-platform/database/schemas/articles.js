import { RawMongoSchemaDefinition } from '#rawmongo/migrations';

export default new RawMongoSchemaDefinition({
  name: 'articles',
  collection: 'articles',
  indexes: [
    { key: { slug: 1 }, options: { unique: true, name: 'articles_slug_unique' } },
    { key: { status: 1, published_at: -1 }, options: { name: 'articles_published_timeline' } },
    { key: { author_id: 1, created_at: -1 }, options: { name: 'articles_author_timeline' } },
  ],
});
