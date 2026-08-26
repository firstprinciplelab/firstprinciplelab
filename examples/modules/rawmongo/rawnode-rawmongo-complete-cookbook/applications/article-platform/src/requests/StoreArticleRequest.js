import { Validator } from '#rawmongo/orm';

const schema = Object.freeze({
  author_id: Object.freeze({ type: String, required: true }),
  title: Object.freeze({ type: String, required: true, minLength: 3 }),
  slug: Object.freeze({ type: String, required: true, lowercase: true }),
  body: Object.freeze({ type: String, required: true, minLength: 10 }),
  excerpt: Object.freeze({ type: String, required: false }),
  tag_ids: Object.freeze({ type: [String], required: false }),
});

export class StoreArticleRequest {
  constructor(validator = new Validator()) { this.validator = validator; }
  async validate(input) { return this.validator.validate(input, schema); }
}

export default StoreArticleRequest;
