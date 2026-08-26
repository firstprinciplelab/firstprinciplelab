export class MediaPageController {
  constructor(media) { this.media = media; }
  async index(req) { return { view: 'media.index', data: await this.media.list(req.params.productId, { limit: req.query?.limit, cursor: req.query?.cursor }, req.storageContext || {}) }; }
}
export default MediaPageController;
