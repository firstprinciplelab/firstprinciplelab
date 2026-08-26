export class MediaUploadController {
  constructor(media) { this.media = media; }
  async store(req) { return { status: 201, body: await this.media.upload({ productId: req.params.productId, filename: req.file.filename, contentType: req.file.contentType, contentLength: req.file.contentLength, stream: req.file.stream }, req.storageContext || { userId: req.user?.id }) }; }
}
export default MediaUploadController;
