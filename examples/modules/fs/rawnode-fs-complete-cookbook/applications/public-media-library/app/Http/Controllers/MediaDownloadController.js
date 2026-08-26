export class MediaDownloadController {
  constructor(media) { this.media = media; }
  async show(req) { const opened = await this.media.open(req.params.path, { range: req.headers?.range }, req.storageContext || {}); return { status: req.headers?.range ? 206 : 200, headers: { 'content-type': opened.stat.contentType || 'application/octet-stream', 'content-length': opened.stat.size }, body: opened.stream }; }
  async destroy(req) { await this.media.remove(req.params.path, req.storageContext || {}); return { status: 204, body: null }; }
}
export default MediaDownloadController;
