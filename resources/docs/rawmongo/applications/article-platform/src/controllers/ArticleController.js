export class ArticleController {
  constructor({ service, repository, request }) {
    this.service = service; this.repository = repository; this.request = request;
  }

  async index(req, res) {
    const page = await this.repository.published().paginate(Number(req?.query?.per_page || 20), Number(req?.query?.page || 1));
    return res?.json ? res.json(page) : page;
  }

  async show(req, res) {
    const article = await this.repository.bySlug(req?.params?.slug);
    if (!article) return res?.status ? res.status(404).json({ error: 'Article not found.' }) : null;
    const payload = article.toObject();
    return res?.json ? res.json(payload) : payload;
  }

  async store(req, res) {
    const input = await this.request.validate(req?.body || {});
    const article = await this.service.create(input);
    const payload = article.toObject();
    return res?.status ? res.status(201).json(payload) : payload;
  }

  async publish(req, res) {
    const article = await this.repository.find(req?.params?.id);
    if (!article) return res?.status ? res.status(404).json({ error: 'Article not found.' }) : null;
    const published = await this.service.publish(article);
    return res?.json ? res.json(published.toObject()) : published.toObject();
  }
}

export default ArticleController;
